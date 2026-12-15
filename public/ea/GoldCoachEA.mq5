//+------------------------------------------------------------------+
//| GoldCoachEA.mq5  v1.2                                            |
//| MT5 robot for the Gold Coach website.                            |
//|                                                                  |
//| Every few seconds it asks your Gold Coach website for a signal   |
//| (POST /api/ea/poll). When the site says BUY NOW / SELL NOW it    |
//| sizes the lot from YOUR balance and the site's risk %, and       |
//| places a market order WITH stop loss and take profit. It follows |
//| the site's trade manager (break-even, trailing, early exit) and  |
//| reports every open/close back to the site's journal.            |
//|                                                                  |
//| Your MT5 password never leaves MT5. The robot only sends account |
//| number, server, balance, and its own positions to your site.     |
//|                                                                  |
//| SAFETY: refuses real-money accounts unless BOTH AllowRealAccount |
//| (below) is true AND the website allows real accounts.            |
//| No martingale, no averaging, no grid, never removes a stop.      |
//| Filters: spread, high-impact news, Friday close, daily rollover  |
//| and Monday open. One trade at a time. Restart-safe.              |
//| v1.3: also draws sloped trend lines / channels (BraveFx).       |
//| v1.2: draws the active strategy's marks on the chart (NCI candle |
//| types, patterns, key level, BRT, POI, IMB, ranges, signal lines).|
//+------------------------------------------------------------------+
#property copyright "Gold Coach (education only)"
#property version   "1.30"
#property description "Takes Gold Coach signals with fixed % risk, SL and TP. Demo first."

#include <Trade\Trade.mqh>

#define EA_VERSION "1.30"

input group "Connection"
input string ServerUrl          = "https://your-domain.com"; // Your Gold Coach website (also add it in Tools > Options > Expert Advisors)
input string Token              = "";        // Robot token from the website's Auto-trade page
input int    PollSeconds        = 5;         // How often to ask the website (seconds)
input group "Account and size"
input string TradeSymbol        = "";        // Empty = auto (chart symbol, or XAUUSD / XAUUSDm / XAUUSDc ...)
input bool   AllowRealAccount   = false;     // Keep false until you have weeks of good demo results
input double MaxLots            = 1.00;      // Never open more than this many lots in one trade
input double MaxRiskPct         = 5.0;       // Never risk more than this % per trade, whatever the website says
input double MinLotOverRisk     = 1.3;       // If the minimum lot risks more than planned: allow up to this many times the planned risk, otherwise skip
input group "Entry filters"
input double MaxSpread          = 0.60;      // Skip entries when the spread is wider than this ($ price units)
input double MaxSpreadPctOfStop = 10.0;      // ...or wider than this % of the stop distance
input double ExtraDrift         = 0.50;      // Extra $ allowed between the website price feed and your broker price
input bool   NewsFilter         = true;      // No new trades around high-impact news (MT5 built-in economic calendar)
input string NewsCurrencies     = "USD";     // Comma separated, e.g. "USD,EUR"
input int    NewsMinutesBefore  = 30;        // Blackout starts this many minutes before the news
input int    NewsMinutesAfter   = 30;        // ...and ends this many minutes after
input int    FridayCutoffCAT    = 21;        // No new trades on Friday from this hour (Zambia time, CAT = UTC+2)
input int    RolloverFromCAT    = 23;        // No new trades from this hour (daily rollover: wide spreads)...
input int    RolloverToCAT      = 2;         // ...until this hour (also skips the Monday open gap)
input group "Chart marks"
input bool   DrawMarks          = true;      // Draw the website strategy's marks on this chart
input int    MarksBars          = 300;       // Closed candles sent to the website for the marks (80-1500)
input int    MarksCandles       = 150;       // Label candle types / patterns on this many recent candles
input bool   MarksCandleLabels  = true;      // Show M / SM / P / D candle letters (NCI)
input int    MarksFontSize      = 8;         // Font size of the labels
input group "Execution"
input ulong  Magic              = 20261213;  // Identifies this robot's trades
input int    SlippagePoints     = 50;        // Max slippage in points
input int    OrderRetries       = 3;         // Retries on requote / price changed / timeout

CTrade   trade;
string   g_symbol     = "";
string   g_lastSignal = "";   // last signal id acted on (one attempt per signal)
string   g_noteKeys[];        // de-duplicates messages sent to the website log
string   g_noteVals[];
int      g_digits     = 2;
ulong    g_tracked[];         // position ids opened by this robot
ulong    g_reported[];        // position ids whose close was reported
string   g_queue[];           // reports that failed to send: "path\tbody"
string   g_cmds[];            // manager commands waiting to be executed (freeze level, market closed...)
int      g_cmdTries[];
datetime g_marksBar    = 0;    // chart candle the marks were drawn for
datetime g_marksAt     = 0;    // when the marks were last requested
string   g_marksStatus = "";   // signal status when the marks were drawn
string   g_marksInfo   = "";   // one-line summary shown in the status text
string   g_lastStatus  = "";   // signal status from the last successful poll
int      g_marksFails  = 0;

//+------------------------------------------------------------------+
//| Small helpers                                                    |
//+------------------------------------------------------------------+
string Trim(string s) { StringTrimLeft(s); StringTrimRight(s); return s; }

string UrlEncode(const string s)
  {
   uchar b[];
   int n = StringToCharArray(s, b, 0, WHOLE_ARRAY, CP_UTF8);
   string out = "";
   for(int i = 0; i < n - 1; i++)
     {
      uchar c = b[i];
      if((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~')
         out += CharToString(c);
      else
         out += StringFormat("%%%02X", c);
     }
   return out;
  }

string BaseUrl()
  {
   string u = Trim(ServerUrl);
   while(StringLen(u) > 0 && StringSubstr(u, StringLen(u) - 1) == "/")
      u = StringSubstr(u, 0, StringLen(u) - 1);
   return u;
  }

string Px(double v) { return DoubleToString(v, g_digits); }
string IdStr(ulong v) { return IntegerToString((long)v); }

bool InList(ulong &arr[], ulong id)
  {
   for(int i = 0; i < ArraySize(arr); i++)
      if(arr[i] == id)
         return true;
   return false;
  }
void AddToList(ulong &arr[], ulong id)
  {
   if(InList(arr, id))
      return;
   int n = ArraySize(arr);
   ArrayResize(arr, n + 1);
   arr[n] = id;
  }

// POST form data to the website. Returns the HTTP status (or -1) and the body in `response`.
int Http(const string path, const string body, string &response)
  {
   char data[], result[];
   string resHeaders;
   int n = StringToCharArray(body, data, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(data, (int)MathMax(n - 1, 0)); // drop the trailing zero
   string headers = "Content-Type: application/x-www-form-urlencoded\r\nAuthorization: Bearer " + Token + "\r\n";
   ResetLastError();
   int code = WebRequest("POST", BaseUrl() + path, headers, 7000, data, result, resHeaders);
   if(code == -1)
     {
      int err = GetLastError();
      if(err == 4014)
         Comment("Gold Coach robot: add ", BaseUrl(), " in Tools > Options > Expert Advisors > Allow WebRequest for listed URL");
      else
         Comment("Gold Coach robot: cannot reach the website (error ", err, "). Retrying. Broker SL/TP still protect open trades.");
      response = "";
      return -1;
     }
   response = CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8);
   return code;
  }

// Reports that must arrive (opened / closed): queued and retried if the website is unreachable.
void Report(const string path, const string body)
  {
   string r;
   int code = Http(path, body, r);
   if(code == 200)
      return;
   if(code == 401 || code == 400)
     {
      Print("GoldCoach: report rejected by the website (", code, "): ", r);
      return;
     }
   int n = ArraySize(g_queue);
   if(n >= 50)
      return;
   ArrayResize(g_queue, n + 1);
   g_queue[n] = path + "\t" + body;
  }
void FlushQueue()
  {
   int n = ArraySize(g_queue);
   if(n == 0)
      return;
   string keep[];
   for(int i = 0; i < n; i++)
     {
      int tab = StringFind(g_queue[i], "\t");
      string r;
      int code = Http(StringSubstr(g_queue[i], 0, tab), StringSubstr(g_queue[i], tab + 1), r);
      if(code == -1 || code >= 500)
        {
         int k = ArraySize(keep);
         ArrayResize(keep, k + 1);
         keep[k] = g_queue[i];
        }
     }
   ArrayResize(g_queue, ArraySize(keep));
   for(int i = 0; i < ArraySize(keep); i++)
      g_queue[i] = keep[i];
  }

string Val(const string resp, const string key)
  {
   string lines[];
   int n = StringSplit(resp, '\n', lines);
   for(int i = 0; i < n; i++)
     {
      int p = StringFind(lines[i], "=");
      if(p > 0 && StringSubstr(lines[i], 0, p) == key)
         return Trim(StringSubstr(lines[i], p + 1));
     }
   return "";
  }

void SendNote(const string text, const string level)
  {
   Print("GoldCoach: ", text);
   string r;
   Http("/api/ea/event", "level=" + level + "&text=" + UrlEncode(text), r);
  }

// Sends a message to the website's "Robot activity" log. With a `key`, a message is sent once per key
// (so a "waiting" message is not repeated every 5 seconds).
void Note(const string text, const string level = "info", const string key = "")
  {
   string k = (key == "") ? text : key;
   for(int i = 0; i < ArraySize(g_noteKeys); i++)
      if(g_noteKeys[i] == k)
         return;
   int n = ArraySize(g_noteKeys);
   if(n > 200)
     {
      ArrayResize(g_noteKeys, 0);
      ArrayResize(g_noteVals, 0);
      n = 0;
     }
   ArrayResize(g_noteKeys, n + 1);
   ArrayResize(g_noteVals, n + 1);
   g_noteKeys[n] = k;
   g_noteVals[n] = text;
   SendNote(text, level);
  }

string TradeModeName()
  {
   long m = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(m == ACCOUNT_TRADE_MODE_DEMO)
      return "demo";
   if(m == ACCOUNT_TRADE_MODE_CONTEST)
      return "contest";
   return "real";
  }
bool IsReal() { return TradeModeName() == "real"; }

//+------------------------------------------------------------------+
//| Symbol: Exness uses suffixes (XAUUSDm, XAUUSDc ...)              |
//+------------------------------------------------------------------+
bool SymbolOk(const string s)
  {
   bool custom = false;
   if(!SymbolExist(s, custom))
      return false;
   return SymbolSelect(s, true);
  }
string ResolveSymbol()
  {
   string want = Trim(TradeSymbol);
   if(want != "")
      return SymbolOk(want) ? want : "";
   if(StringFind(_Symbol, "XAU") == 0 || StringFind(_Symbol, "GOLD") == 0)
      return _Symbol;
   string tries[] = {"XAUUSD", "XAUUSDm", "XAUUSDc", "XAUUSD.", "XAUUSD#", "XAUUSDz", "GOLD"};
   for(int i = 0; i < ArraySize(tries); i++)
      if(SymbolOk(tries[i]))
         return tries[i];
   return "";
  }

//+------------------------------------------------------------------+
//| Positions                                                        |
//+------------------------------------------------------------------+
// Finds a position by its id. Returns the ticket (0 if not open) and leaves it selected.
ulong SelectById(ulong id)
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      if((ulong)PositionGetInteger(POSITION_IDENTIFIER) == id)
         return t;
     }
   return 0;
  }

int CountMine()
  {
   int c = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) == Magic && PositionGetString(POSITION_SYMBOL) == g_symbol)
         c++;
     }
   return c;
  }

// True if this signal was already traded: an open position, deal or filled order in the last 3 days
// carries its id in the comment. Prevents double orders after a restart or a lost reply.
bool SignalAlreadyTaken(const string sid)
  {
   string tag = "GC " + sid;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t > 0 && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic && StringFind(PositionGetString(POSITION_COMMENT), tag) == 0)
         return true;
     }
   if(HistorySelect(TimeCurrent() - 3 * 86400, TimeCurrent() + 3600))
     {
      for(int i = HistoryDealsTotal() - 1; i >= 0; i--)
        {
         ulong d = HistoryDealGetTicket(i);
         if(d > 0 && (ulong)HistoryDealGetInteger(d, DEAL_MAGIC) == Magic && StringFind(HistoryDealGetString(d, DEAL_COMMENT), tag) == 0)
            return true;
        }
      for(int i = HistoryOrdersTotal() - 1; i >= 0; i--)
        {
         ulong o = HistoryOrderGetTicket(i);
         if(o > 0 && (ulong)HistoryOrderGetInteger(o, ORDER_MAGIC) == Magic && StringFind(HistoryOrderGetString(o, ORDER_COMMENT), tag) == 0
            && HistoryOrderGetInteger(o, ORDER_STATE) == ORDER_STATE_FILLED)
            return true;
        }
     }
   return false;
  }

// Report the close of a position (from history). Used live and to catch up after a restart.
bool ReportCloseFromHistory(ulong posId)
  {
   if(InList(g_reported, posId) || SelectById(posId) > 0)
      return false;
   if(!HistorySelectByPosition(posId))
      return false;
   double price = 0, profit = 0;
   bool found = false;
   for(int i = 0; i < HistoryDealsTotal(); i++)
     {
      ulong d = HistoryDealGetTicket(i);
      if(d == 0)
         continue;
      profit += HistoryDealGetDouble(d, DEAL_PROFIT) + HistoryDealGetDouble(d, DEAL_COMMISSION) + HistoryDealGetDouble(d, DEAL_SWAP);
      long e = HistoryDealGetInteger(d, DEAL_ENTRY);
      if(e == DEAL_ENTRY_OUT || e == DEAL_ENTRY_OUT_BY)
        {
         price = HistoryDealGetDouble(d, DEAL_PRICE);
         found = true;
        }
     }
   if(!found)
      return false;
   AddToList(g_reported, posId);
   Report("/api/ea/closed", "ticket=" + IdStr(posId) + "&price=" + Px(price) + "&profit=" + DoubleToString(profit, 2));
   return true;
  }

//+------------------------------------------------------------------+
//| Time and news filters                                            |
//+------------------------------------------------------------------+
// Returns "" when new trades are allowed by the clock, otherwise the reason.
string ClockBlock()
  {
   MqlDateTime c;
   TimeToStruct(TimeGMT() + 7200, c); // Zambia time (CAT)
   int h = c.hour;
   if(c.day_of_week == 6 || c.day_of_week == 0)
      return "weekend";
   if(c.day_of_week == 5 && h >= FridayCutoffCAT)
      return "Friday close (no new trades after " + IntegerToString(FridayCutoffCAT) + ":00 CAT)";
   bool roll = (RolloverFromCAT > RolloverToCAT) ? (h >= RolloverFromCAT || h < RolloverToCAT) : (h >= RolloverFromCAT && h < RolloverToCAT);
   if(roll)
      return "daily rollover / market open (" + IntegerToString(RolloverFromCAT) + ":00-" + IntegerToString(RolloverToCAT) + ":00 CAT, wide spreads)";
   return "";
  }

// High-impact news from MT5's built-in economic calendar. Returns "" if clear.
string NewsBlock()
  {
   if(!NewsFilter)
      return "";
   datetime now = TimeTradeServer();
   string cur[];
   int nc = StringSplit(NewsCurrencies, ',', cur);
   for(int k = 0; k < nc; k++)
     {
      MqlCalendarValue vals[];
      string ccy = Trim(cur[k]);
      ResetLastError();
      int n = CalendarValueHistory(vals, now - NewsMinutesAfter * 60, now + NewsMinutesBefore * 60, NULL, ccy);
      if(n < 0)
        {
         Note("MT5 economic calendar is not available (error " + IntegerToString(GetLastError()) + "). News filter relies on the website only.", "warn", "calendar");
         return "";
        }
      for(int i = 0; i < n; i++)
        {
         MqlCalendarEvent ev;
         if(CalendarEventById(vals[i].event_id, ev) && ev.importance == CALENDAR_IMPORTANCE_HIGH)
            return "high-impact " + ccy + " news: " + ev.name + " at " + TimeToString(vals[i].time, TIME_MINUTES) + " (server time)";
        }
     }
   return "";
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   g_symbol = ResolveSymbol();
   if(g_symbol == "")
     {
      Alert("Gold Coach robot: gold symbol not found. Set TradeSymbol (XAUUSD, XAUUSDm or XAUUSDc) or attach to a gold chart.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(StringLen(Trim(Token)) < 10)
     {
      Alert("Gold Coach robot: paste the token from the website's Auto-trade page into the Token input.");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(StringFind(BaseUrl(), "your-domain.com") >= 0 || StringFind(BaseUrl(), "http") != 0)
     {
      Alert("Gold Coach robot: set ServerUrl to your website address, starting with https://");
      return INIT_PARAMETERS_INCORRECT;
     }
   if(MQLInfoInteger(MQL_TESTER))
     {
      Alert("Gold Coach robot needs the live website, so it cannot run in the Strategy Tester. Use the website's Strategy Lab for backtests.");
      return INIT_FAILED;
     }
   g_digits = (int)SymbolInfoInteger(g_symbol, SYMBOL_DIGITS);
   trade.SetExpertMagicNumber(Magic);
   trade.SetDeviationInPoints(SlippagePoints);
   trade.SetTypeFillingBySymbol(g_symbol);
   trade.SetAsyncMode(false);
   trade.LogLevel(LOG_LEVEL_ERRORS);
   // Re-adopt this robot's open positions after a restart.
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t > 0 && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic)
         AddToList(g_tracked, (ulong)PositionGetInteger(POSITION_IDENTIFIER));
     }
   if(IsReal() && !AllowRealAccount)
      Print("GoldCoach: REAL-money account and AllowRealAccount=false, so the robot will only report status and will not trade.");
   Print("GoldCoach: started on ", g_symbol, " (", TradeModeName(), " account, ", AccountInfoString(ACCOUNT_CURRENCY), ")");
   EventSetTimer((int)MathMax(PollSeconds, 2));
   Poll();
   if(DrawMarks)
     {
      g_marksBar = 0;
      UpdateMarks(g_lastStatus); // draw straight away, also at the weekend when no new candle forms
     }
   return INIT_SUCCEEDED;
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
   ObjectsDeleteAll(0, "GCM_");
   ObjectDelete(0, "GCI_info");
   ChartRedraw(0);
  }

void OnTick() {}
void OnTimer()
  {
   Poll();
   if(DrawMarks)
      UpdateMarks(g_lastStatus);
  }

//+------------------------------------------------------------------+
void Poll()
  {
   FlushQueue();
   bool algo = TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) && MQLInfoInteger(MQL_TRADE_ALLOWED);
   string body = "login=" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))
                 + "&server=" + UrlEncode(AccountInfoString(ACCOUNT_SERVER))
                 + "&company=" + UrlEncode(AccountInfoString(ACCOUNT_COMPANY))
                 + "&trade_mode=" + TradeModeName()
                 + "&balance=" + DoubleToString(AccountInfoDouble(ACCOUNT_BALANCE), 2)
                 + "&equity=" + DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY), 2)
                 + "&currency=" + UrlEncode(AccountInfoString(ACCOUNT_CURRENCY))
                 + "&symbol=" + UrlEncode(g_symbol)
                 + "&allow_real=" + (AllowRealAccount ? "1" : "0")
                 + "&connected=" + (TerminalInfoInteger(TERMINAL_CONNECTED) ? "1" : "0")
                 + "&algo=" + (algo ? "1" : "0")
                 + "&ea_version=" + EA_VERSION;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t == 0)
         continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != Magic || PositionGetString(POSITION_SYMBOL) != g_symbol)
         continue;
      ulong id = (ulong)PositionGetInteger(POSITION_IDENTIFIER);
      AddToList(g_tracked, id);
      string type = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "BUY" : "SELL";
      string p = IdStr(id) + "|" + type + "|" + DoubleToString(PositionGetDouble(POSITION_VOLUME), 2) + "|"
                 + Px(PositionGetDouble(POSITION_PRICE_OPEN)) + "|" + Px(PositionGetDouble(POSITION_SL)) + "|"
                 + Px(PositionGetDouble(POSITION_TP)) + "|" + DoubleToString(PositionGetDouble(POSITION_PROFIT), 2);
      body += "&pos=" + UrlEncode(p);
     }

   string resp;
   int code = Http("/api/ea/poll", body, resp);
   if(code == 401)
     {
      Comment("Gold Coach robot: the website rejected the token. Create a new one on the Auto-trade page.");
      return;
     }
   if(code != 200 || Val(resp, "ok") != "1")
      return;

   // 1) Catch up on closes the website still thinks are open (e.g. closed while MT5 was off).
   string jo = Val(resp, "journal_open");
   if(jo != "")
     {
      string ids[];
      int n = StringSplit(jo, ',', ids);
      for(int i = 0; i < n; i++)
        {
         ulong id = (ulong)StringToInteger(ids[i]);
         if(id > 0 && SelectById(id) == 0)
            ReportCloseFromHistory(id);
        }
     }

   // 2) Trade-manager commands (new ones, then any that had to wait).
   string lines[];
   int n2 = StringSplit(resp, '\n', lines);
   for(int i = 0; i < n2; i++)
      if(StringFind(lines[i], "cmd=") == 0)
         QueueCommand(Trim(StringSubstr(lines[i], 4)));
   RunCommands();

   // 3) New signal?
   string sid = Val(resp, "signal_id");
   if(sid != "" && sid != g_lastSignal)
      TryTrade(resp, sid);

   g_lastStatus = Val(resp, "status");

   string clock = ClockBlock();
   Comment("Gold Coach robot v", EA_VERSION, "  |  ", g_symbol, "  |  ", TradeModeName(), " account  |  auto-trading ",
           (Val(resp, "enabled") == "1" ? "ON" : "OFF"), "  |  risk ", Val(resp, "risk_pct"), "%  |  ", Val(resp, "status"),
           "\n", Val(resp, "message"),
           (clock != "" ? "\nNo new trades now: " + clock : ""),
           (IsReal() && !AllowRealAccount ? "\nREAL account: trading disabled by AllowRealAccount=false" : ""),
           (!algo ? "\nAlgo Trading is OFF in MT5: the robot cannot trade" : ""),
           (ArraySize(g_queue) > 0 ? "\n" + IntegerToString(ArraySize(g_queue)) + " report(s) waiting to be sent" : ""),
           (DrawMarks && g_marksInfo != "" ? "\nMarks: " + g_marksInfo : ""),
           (!DrawMarks ? "\nMarks: off (input DrawMarks = false)" : ""));
  }


//+------------------------------------------------------------------+
//| Chart marks: the website analyses this chart's candles with the  |
//| active strategy and answers with drawing objects.                |
//+------------------------------------------------------------------+
string TfName()
  {
   switch(Period())
     {
      case PERIOD_M1:  return "M1";
      case PERIOD_M5:  return "M5";
      case PERIOD_M15: return "M15";
      case PERIOD_M30: return "M30";
      case PERIOD_H1:  return "H1";
      case PERIOD_H4:  return "H4";
      case PERIOD_D1:  return "D1";
     }
   return "OTHER";
  }

// Small status line in the bottom-left corner of the chart (also visible when the website is unreachable).
void MarksInfo(const string text)
  {
   g_marksInfo = text;
   if(ObjectFind(0, "GCI_info") < 0)
     {
      ObjectCreate(0, "GCI_info", OBJ_LABEL, 0, 0, 0);
      ObjectSetInteger(0, "GCI_info", OBJPROP_CORNER, CORNER_LEFT_LOWER);
      ObjectSetInteger(0, "GCI_info", OBJPROP_ANCHOR, ANCHOR_LEFT_LOWER);
      ObjectSetInteger(0, "GCI_info", OBJPROP_XDISTANCE, 8);
      ObjectSetInteger(0, "GCI_info", OBJPROP_YDISTANCE, 8);
      ObjectSetInteger(0, "GCI_info", OBJPROP_FONTSIZE, 8);
      ObjectSetInteger(0, "GCI_info", OBJPROP_COLOR, clrGoldenrod);
      ObjectSetInteger(0, "GCI_info", OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, "GCI_info", OBJPROP_HIDDEN, true);
     }
   ObjectSetString(0, "GCI_info", OBJPROP_TEXT, "Gold Coach marks: " + text);
   ChartRedraw(0);
  }

void UpdateMarks(const string status)
  {
   if(_Symbol != g_symbol)
     {
      MarksInfo("open a " + g_symbol + " chart to see the strategy marks (this chart is " + _Symbol + ")");
      return;
     }
   if(TfName() == "OTHER")
     {
      MarksInfo("use M1, M5, M15, M30, H1, H4 or D1 for marks");
      return;
     }
   datetime bar = iTime(_Symbol, PERIOD_CURRENT, 0);
   bool newBar = (bar != g_marksBar);
   bool statusChanged = (status != g_marksStatus);
   bool stale = (TimeLocal() - g_marksAt > 300);
   if(!newBar && !statusChanged && !stale)
      return;
   if(TimeLocal() - g_marksAt < 3 && !newBar) // never more than one request every few seconds
      return;
   if(g_marksFails > 0 && TimeLocal() - g_marksAt < MathMin(60, 5 * g_marksFails)) // back off after errors
      return;
   g_marksAt = TimeLocal();

   int want = (int)MathMax(80, MathMin(1500, MarksBars));
   MqlRates rates[];
   ArraySetAsSeries(rates, false);
   int got = CopyRates(_Symbol, PERIOD_CURRENT, 1, want, rates); // closed candles only, oldest first
   if(got < 80)
     {
      MarksInfo("waiting for chart history (" + IntegerToString(got) + " candles loaded)");
      g_marksAt = 0;
      return;
     }
   string bars = "";
   for(int i = 0; i < got; i++)
     {
      if(i > 0)
         bars += ";";
      bars += IntegerToString((long)rates[i].time) + "," + Px(rates[i].open) + "," + Px(rates[i].high) + "," + Px(rates[i].low) + "," + Px(rates[i].close);
     }
   double mid = (SymbolInfoDouble(_Symbol, SYMBOL_BID) + SymbolInfoDouble(_Symbol, SYMBOL_ASK)) / 2.0;
   string body = "tf=" + TfName() + "&digits=" + IntegerToString(g_digits) + "&price=" + Px(mid)
                 + "&count=" + IntegerToString(MarksCandles) + "&candles=" + (MarksCandleLabels ? "1" : "0") + "&bars=" + bars;
   string resp;
   int code = Http("/api/ea/marks", body, resp);
   if(code != 200 || Val(resp, "ok") != "1")
     {
      g_marksFails++;
      string why = (code == -1) ? "website not reachable (check Tools > Options > Expert Advisors > WebRequest URL)"
                   : (code == 404) ? "the website is an older version: update the website and restart it (pm2 restart gold-coach)"
                   : (code == 401) ? "token rejected: create a new token on the MT5 robot page"
                   : "HTTP " + IntegerToString(code);
      MarksInfo("could not load, " + why + ". Retrying.");
      if(g_marksFails == 1 || g_marksFails % 20 == 0)
         Print("GoldCoach marks: request failed, HTTP ", code, " ", StringSubstr(resp, 0, 160));
      return;
     }
   g_marksFails = 0;
   g_marksBar = bar;
   g_marksStatus = status;
   int drawn = DrawMarksFrom(resp, rates[got - 1].time);
   string sum = Val(resp, "summary");
   MarksInfo(Val(resp, "strategy") + (sum != "" ? "  |  " + sum : "") + "  |  " + IntegerToString(drawn) + " marks on " + TfName());
   Print("GoldCoach marks: drew ", drawn, " objects on ", _Symbol, " ", TfName(), " (", Val(resp, "strategy"), ")");
  }

void MarkText(const string name, datetime t, double p, color c, const string txt, bool above)
  {
   if(!ObjectCreate(0, name, OBJ_TEXT, 0, t, p))
      return;
   ObjectSetString(0, name, OBJPROP_TEXT, txt);
   ObjectSetString(0, name, OBJPROP_FONT, "Arial Bold");
   ObjectSetInteger(0, name, OBJPROP_FONTSIZE, MarksFontSize);
   ObjectSetInteger(0, name, OBJPROP_COLOR, c);
   ObjectSetInteger(0, name, OBJPROP_ANCHOR, above ? ANCHOR_LOWER : ANCHOR_UPPER);
   ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
  }

int DrawMarksFrom(const string resp, datetime lastBar)
  {
   ObjectsDeleteAll(0, "GCM_");
   datetime right = lastBar + PeriodSeconds(PERIOD_CURRENT) * 3;
   string lines[];
   int n = StringSplit(resp, '\n', lines);
   int k = 0;
   for(int i = 0; i < n; i++)
     {
      if(StringFind(lines[i], "o=") != 0)
         continue;
      string f[];
      int m = StringSplit(Trim(StringSubstr(lines[i], 2)), '|', f);
      if(m < 4)
         continue;
      string name = "GCM_" + IntegerToString(k++);
      string type = f[0];
      if(type == "TXT" && m >= 6)
        {
         MarkText(name, (datetime)StringToInteger(f[1]), StringToDouble(f[2]), StringToColor(f[3]), f[4], f[5] == "1");
        }
      else if(type == "ARW" && m >= 5)
        {
         bool up = (f[4] == "1");
         if(!ObjectCreate(0, name, OBJ_ARROW, 0, (datetime)StringToInteger(f[1]), StringToDouble(f[2])))
            continue;
         ObjectSetInteger(0, name, OBJPROP_ARROWCODE, up ? 233 : 234);
         ObjectSetInteger(0, name, OBJPROP_COLOR, StringToColor(f[3]));
         ObjectSetInteger(0, name, OBJPROP_ANCHOR, up ? ANCHOR_TOP : ANCHOR_BOTTOM);
         ObjectSetInteger(0, name, OBJPROP_WIDTH, 1);
         ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
         ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
        }
      else if(type == "LVL" && m >= 7)
        {
         datetime t1 = (datetime)StringToInteger(f[1]);
         double p = StringToDouble(f[2]);
         if(!ObjectCreate(0, name, OBJ_TREND, 0, t1, p, right, p))
            continue;
         ObjectSetInteger(0, name, OBJPROP_COLOR, StringToColor(f[3]));
         ObjectSetInteger(0, name, OBJPROP_STYLE, f[4] == "2" ? STYLE_DASH : STYLE_SOLID);
         ObjectSetInteger(0, name, OBJPROP_WIDTH, (int)StringToInteger(f[5]));
         ObjectSetInteger(0, name, OBJPROP_RAY_RIGHT, true);
         ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
         ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
         ObjectSetString(0, name, OBJPROP_TOOLTIP, f[6] + " " + DoubleToString(p, g_digits));
         MarkText(name + "_t", right, p, StringToColor(f[3]), f[6] + " " + DoubleToString(p, g_digits), true);
        }
      else if(type == "TL" && m >= 9)
        {
         // Sloped line (trend line / channel): o=TL|t1|p1|t2|p2|color|style|width|label, extended to the right.
         datetime t1 = (datetime)StringToInteger(f[1]);
         datetime t2 = (datetime)StringToInteger(f[3]);
         double p1 = StringToDouble(f[2]), p2 = StringToDouble(f[4]);
         if(t2 <= t1)
            continue;
         if(!ObjectCreate(0, name, OBJ_TREND, 0, t1, p1, t2, p2))
            continue;
         ObjectSetInteger(0, name, OBJPROP_COLOR, StringToColor(f[5]));
         ObjectSetInteger(0, name, OBJPROP_STYLE, f[6] == "2" ? STYLE_DASH : STYLE_SOLID);
         ObjectSetInteger(0, name, OBJPROP_WIDTH, (int)StringToInteger(f[7]));
         ObjectSetInteger(0, name, OBJPROP_RAY_RIGHT, true);
         ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
         ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
         ObjectSetString(0, name, OBJPROP_TOOLTIP, f[8]);
         MarkText(name + "_t", t2, p2, StringToColor(f[5]), f[8], true);
        }
      else if(type == "BOX" && m >= 7)
        {
         datetime t1 = (datetime)StringToInteger(f[1]);
         datetime t2 = (datetime)StringToInteger(f[3]);
         if(t2 <= 0)
            t2 = right;
         double p1 = StringToDouble(f[2]), p2 = StringToDouble(f[4]);
         if(!ObjectCreate(0, name, OBJ_RECTANGLE, 0, t1, p1, t2, p2))
            continue;
         ObjectSetInteger(0, name, OBJPROP_COLOR, StringToColor(f[5]));
         ObjectSetInteger(0, name, OBJPROP_STYLE, STYLE_SOLID);
         ObjectSetInteger(0, name, OBJPROP_WIDTH, 1);
         ObjectSetInteger(0, name, OBJPROP_FILL, false);
         ObjectSetInteger(0, name, OBJPROP_BACK, true);
         ObjectSetInteger(0, name, OBJPROP_SELECTABLE, false);
         ObjectSetInteger(0, name, OBJPROP_HIDDEN, true);
         ObjectSetString(0, name, OBJPROP_TOOLTIP, f[6]);
         MarkText(name + "_t", t2, MathMax(p1, p2), StringToColor(f[5]), f[6], true);
        }
     }
   ChartRedraw(0);
   return k;
  }

//+------------------------------------------------------------------+
void TryTrade(const string resp, const string sid)
  {
   if(Val(resp, "enabled") != "1")
      return;
   if(IsReal() && (!AllowRealAccount || Val(resp, "allow_live") != "1"))
     {
      Note("Signal " + sid + " skipped: real-money account is not allowed.", "warn");
      g_lastSignal = sid;
      return;
     }
   if(IsReal() && Val(resp, "simulated") == "1")
     {
      g_lastSignal = sid;
      return;
     }
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
     {
      Note("Signal " + sid + " waiting: MT5 is not connected to the broker.", "error", "conn-" + sid);
      return;
     }
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
     {
      Note("Signal " + sid + " waiting: turn on the Algo Trading button in MT5 (and allow algo trading in the robot's settings).", "error", "algo-" + sid);
      return; // try again next poll while the signal is still valid
     }
   if(CountMine() > 0 || SignalAlreadyTaken(sid))
     {
      Note("Signal " + sid + " skipped: the robot already has a trade for it, or another open trade (one at a time).", "info", "taken-" + sid);
      g_lastSignal = sid;
      return;
     }
   string clock = ClockBlock();
   if(clock != "")
     {
      Note("Signal " + sid + " skipped: " + clock + ".", "info", "clock-" + sid);
      return;
     }
   string news = NewsBlock();
   if(news != "")
     {
      Note("Signal " + sid + " skipped: " + news + ".", "warn", "news-" + sid);
      return;
     }

   string action   = Val(resp, "action");
   double entry    = StringToDouble(Val(resp, "entry"));
   double stopDist = StringToDouble(Val(resp, "stop_dist"));
   double rr       = StringToDouble(Val(resp, "rr"));
   double maxDrift = StringToDouble(Val(resp, "max_drift"));
   double riskPct  = MathMin(StringToDouble(Val(resp, "risk_pct")), MaxRiskPct);
   if((action != "BUY" && action != "SELL") || stopDist <= 0 || rr <= 0 || riskPct <= 0)
     {
      Note("Signal " + sid + " ignored: incomplete data from the website.", "error");
      g_lastSignal = sid;
      return;
     }
   bool buy = (action == "BUY");
   long tmode = SymbolInfoInteger(g_symbol, SYMBOL_TRADE_MODE);
   if(tmode == SYMBOL_TRADE_MODE_DISABLED || tmode == SYMBOL_TRADE_MODE_CLOSEONLY
      || (buy && tmode == SYMBOL_TRADE_MODE_SHORTONLY) || (!buy && tmode == SYMBOL_TRADE_MODE_LONGONLY))
     {
      Note("Signal " + sid + " skipped: the broker does not allow this trade on " + g_symbol + " right now.", "warn", "tmode-" + sid);
      return;
     }

   MqlTick tk;
   if(!SymbolInfoTick(g_symbol, tk) || tk.bid <= 0)
      return;
   double spread = tk.ask - tk.bid;
   double spreadCap = MathMin(MaxSpread, stopDist * MaxSpreadPctOfStop / 100.0);
   if(spread > spreadCap)
     {
      Note("Signal " + sid + " waiting: spread " + DoubleToString(spread, 2) + " is too wide (max " + DoubleToString(spreadCap, 2) + ").", "info", "spread-" + sid);
      return;
     }
   double mid = (tk.ask + tk.bid) / 2.0;
   if(MathAbs(mid - entry) > maxDrift + ExtraDrift)
     {
      Note("Signal " + sid + " waiting: broker price is too far from the signal price " + Px(entry) + " (no chasing).", "info", "drift-" + sid);
      return;
     }

   double point = SymbolInfoDouble(g_symbol, SYMBOL_POINT);
   long lvl = MathMax(SymbolInfoInteger(g_symbol, SYMBOL_TRADE_STOPS_LEVEL), SymbolInfoInteger(g_symbol, SYMBOL_TRADE_FREEZE_LEVEL));
   double minGap = (double)lvl * point;
   if(stopDist <= minGap + spread)
     {
      Note("Signal " + sid + " skipped: stop is closer than the broker allows.", "warn");
      g_lastSignal = sid;
      return;
     }

   // Lot size: money at risk / loss of 1.00 lot at the stop. Works for Standard and Cent accounts,
   // because MT5 calculates the loss in your account currency (USD or USC).
   double price     = buy ? tk.ask : tk.bid;
   double slCalc    = buy ? price - stopDist : price + stopDist;
   double balance   = AccountInfoDouble(ACCOUNT_BALANCE);
   double riskMoney = balance * riskPct / 100.0;
   double pl = 0, perLot = 0;
   if(OrderCalcProfit(buy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, g_symbol, 1.0, price, slCalc, pl))
      perLot = MathAbs(pl);
   if(perLot <= 0)
     {
      double tv = SymbolInfoDouble(g_symbol, SYMBOL_TRADE_TICK_VALUE_LOSS), ts = SymbolInfoDouble(g_symbol, SYMBOL_TRADE_TICK_SIZE);
      if(ts > 0)
         perLot = stopDist / ts * tv;
     }
   if(perLot <= 0)
     {
      Note("Signal " + sid + " skipped: could not calculate the lot size.", "error");
      g_lastSignal = sid;
      return;
     }
   double step = SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_STEP);
   double vmin = SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_MIN);
   double vmax = SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_MAX);
   double vlim = SymbolInfoDouble(g_symbol, SYMBOL_VOLUME_LIMIT);
   if(step <= 0)
      step = 0.01;
   double vol = MathFloor(riskMoney / perLot / step + 1e-9) * step;
   if(vol < vmin)
     {
      if(vmin * perLot <= riskMoney * MinLotOverRisk)
         vol = vmin;
      else
        {
         Note("Signal " + sid + " skipped: even the minimum lot (" + DoubleToString(vmin, 2) + ") would risk "
              + DoubleToString(vmin * perLot, 2) + " " + AccountInfoString(ACCOUNT_CURRENCY) + ", more than "
              + DoubleToString(riskPct, 1) + "% of your balance. A Cent account fixes this.", "warn");
         g_lastSignal = sid;
         return;
        }
     }
   vol = MathMin(vol, MathMin(MaxLots, vmax));
   if(vlim > 0)
      vol = MathMin(vol, vlim);
   int volDigits = (int)MathMax(0, MathCeil(-MathLog10(step) - 1e-9));
   vol = NormalizeDouble(MathFloor(vol / step + 1e-9) * step, volDigits);
   if(vol < vmin)
     {
      Note("Signal " + sid + " skipped: MaxLots is below the broker's minimum lot.", "warn");
      g_lastSignal = sid;
      return;
     }

   double margin = 0;
   if(OrderCalcMargin(buy ? ORDER_TYPE_BUY : ORDER_TYPE_SELL, g_symbol, vol, price, margin) && margin > AccountInfoDouble(ACCOUNT_MARGIN_FREE) * 0.9)
     {
      Note("Signal " + sid + " skipped: not enough free margin for " + DoubleToString(vol, volDigits) + " lots.", "warn");
      g_lastSignal = sid;
      return;
     }

   g_lastSignal = sid; // one signal = one order, even if it fails
   string comment = StringSubstr("GC " + sid, 0, 31);
   bool done = false;
   for(int attempt = 0; attempt <= OrderRetries && !done; attempt++)
     {
      if(attempt > 0)
        {
         Sleep(400);
         if(SignalAlreadyTaken(sid))
           {
            done = true; // an earlier attempt went through after all (timeout)
            break;
           }
         if(!SymbolInfoTick(g_symbol, tk))
            break;
         price = buy ? tk.ask : tk.bid;
         if(MathAbs((tk.ask + tk.bid) / 2.0 - entry) > maxDrift + ExtraDrift)
            break; // price ran away while retrying: do not chase
        }
      // SL/TP from the actual price, so the planned risk and 1:rr stay the same.
      double sl = NormalizeDouble(buy ? price - stopDist : price + stopDist, g_digits);
      double tp = NormalizeDouble(buy ? price + stopDist * rr : price - stopDist * rr, g_digits);
      bool ok = buy ? trade.Buy(vol, g_symbol, 0.0, sl, tp, comment) : trade.Sell(vol, g_symbol, 0.0, sl, tp, comment);
      uint rc = trade.ResultRetcode();
      if(ok && (rc == TRADE_RETCODE_DONE || rc == TRADE_RETCODE_PLACED || rc == TRADE_RETCODE_DONE_PARTIAL))
        {
         done = true;
         break;
        }
      bool retry = (rc == TRADE_RETCODE_REQUOTE || rc == TRADE_RETCODE_PRICE_CHANGED || rc == TRADE_RETCODE_PRICE_OFF
                    || rc == TRADE_RETCODE_TIMEOUT || rc == TRADE_RETCODE_CONNECTION || rc == TRADE_RETCODE_TOO_MANY_REQUESTS);
      if(!retry)
        {
         Note("Order for signal " + sid + " failed: " + trade.ResultRetcodeDescription() + " (" + IntegerToString(rc) + ")", "error");
         return;
        }
     }
   if(!done)
     {
      Note("Order for signal " + sid + " not filled after retries (requotes or price moved). Skipped.", "warn");
      return;
     }

   // Find the new position (by comment) and report it with the broker's real numbers.
   Sleep(200);
   ulong posId = 0, ticket = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong t = PositionGetTicket(i);
      if(t > 0 && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic && StringFind(PositionGetString(POSITION_COMMENT), comment) == 0)
        {
         ticket = t;
         posId = (ulong)PositionGetInteger(POSITION_IDENTIFIER);
         break;
        }
     }
   if(ticket == 0)
     {
      ulong deal = trade.ResultDeal();
      if(deal > 0 && HistoryDealSelect(deal))
         posId = (ulong)HistoryDealGetInteger(deal, DEAL_POSITION_ID);
      else
         posId = trade.ResultOrder();
      ticket = SelectById(posId);
     }
   if(ticket == 0)
     {
      Note("Order for " + sid + " sent but the position was not found yet. Check MT5.", "warn");
      return;
     }
   AddToList(g_tracked, posId);
   double fill = PositionGetDouble(POSITION_PRICE_OPEN);
   double psl = PositionGetDouble(POSITION_SL), ptp = PositionGetDouble(POSITION_TP), pvol = PositionGetDouble(POSITION_VOLUME);
   // If the broker dropped the stop (rare), put it back immediately, or close for safety.
   if(psl == 0)
     {
      psl = NormalizeDouble(buy ? fill - stopDist : fill + stopDist, g_digits);
      ptp = NormalizeDouble(buy ? fill + stopDist * rr : fill - stopDist * rr, g_digits);
      if(!trade.PositionModify(ticket, psl, ptp))
        {
         Note("Position " + IdStr(posId) + " opened WITHOUT a stop and setting it failed. Closing it for safety.", "error");
         trade.PositionClose(ticket);
        }
     }
   Report("/api/ea/opened", "signal_id=" + UrlEncode(sid) + "&ticket=" + IdStr(posId) + "&direction=" + action
          + "&price=" + Px(fill) + "&volume=" + DoubleToString(pvol, volDigits) + "&sl=" + Px(psl) + "&tp=" + Px(ptp)
          + "&symbol=" + UrlEncode(g_symbol) + "&currency=" + UrlEncode(AccountInfoString(ACCOUNT_CURRENCY)) + "&trade_mode=" + TradeModeName());
   Print("GoldCoach: opened ", action, " ", pvol, " ", g_symbol, " @ ", fill, " SL ", psl, " TP ", ptp);
  }

//+------------------------------------------------------------------+
//| Trade-manager commands                                           |
//| MOVE_SL|positionId|price   CLOSE|positionId|reason               |
//| CLOSE_ALL|0|reason                                               |
//+------------------------------------------------------------------+
void QueueCommand(const string cmd)
  {
   for(int i = 0; i < ArraySize(g_cmds); i++)
      if(g_cmds[i] == cmd)
         return;
   int n = ArraySize(g_cmds);
   ArrayResize(g_cmds, n + 1);
   ArrayResize(g_cmdTries, n + 1);
   g_cmds[n] = cmd;
   g_cmdTries[n] = 0;
  }

void RunCommands()
  {
   string keep[];
   int keepTries[];
   for(int i = 0; i < ArraySize(g_cmds); i++)
     {
      int res = RunCommand(g_cmds[i]); // 1 = done (or nothing to do), 0 = try again on the next poll
      if(res == 0 && g_cmdTries[i] < 60) // about 5 minutes
        {
         int k = ArraySize(keep);
         ArrayResize(keep, k + 1);
         ArrayResize(keepTries, k + 1);
         keep[k] = g_cmds[i];
         keepTries[k] = g_cmdTries[i] + 1;
        }
      else
         if(res == 0)
            Note("Gave up on command " + g_cmds[i] + " after many tries. Please check MT5.", "error");
     }
   ArrayResize(g_cmds, ArraySize(keep));
   ArrayResize(g_cmdTries, ArraySize(keep));
   for(int i = 0; i < ArraySize(keep); i++)
     {
      g_cmds[i] = keep[i];
      g_cmdTries[i] = keepTries[i];
     }
  }

int RunCommand(const string cmd)
  {
   string p[];
   if(StringSplit(cmd, '|', p) < 2)
      return 1;
   string what = p[0];
   if(!TerminalInfoInteger(TERMINAL_CONNECTED) || !TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
      return 0;
   if(what == "CLOSE_ALL")
     {
      bool all = true;
      for(int i = PositionsTotal() - 1; i >= 0; i--)
        {
         ulong t = PositionGetTicket(i);
         if(t > 0 && (ulong)PositionGetInteger(POSITION_MAGIC) == Magic && !trade.PositionClose(t))
            all = false;
        }
      if(all)
         SendNote("Closed all robot positions (requested from the website).", "warn");
      return all ? 1 : 0;
     }
   ulong id = (ulong)StringToInteger(p[1]);
   ulong t = SelectById(id);
   if(t == 0)
      return 1; // already closed
   if((ulong)PositionGetInteger(POSITION_MAGIC) != Magic)
      return 1; // never touch trades the robot did not open
   string sym = PositionGetString(POSITION_SYMBOL);
   bool buy = PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY;
   double curSL = PositionGetDouble(POSITION_SL), curTP = PositionGetDouble(POSITION_TP);
   MqlTick tk;
   if(!SymbolInfoTick(sym, tk))
      return 0;
   double point  = SymbolInfoDouble(sym, SYMBOL_POINT);
   double freeze = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_FREEZE_LEVEL) * point;
   double stops  = (double)SymbolInfoInteger(sym, SYMBOL_TRADE_STOPS_LEVEL) * point;
   double closePx = buy ? tk.bid : tk.ask;
   // Freeze level: the broker refuses changes while price is this close to the stop or target.
   if(freeze > 0 && ((curSL != 0 && MathAbs(closePx - curSL) <= freeze) || (curTP != 0 && MathAbs(curTP - closePx) <= freeze)))
      return 0;

   if(what == "MOVE_SL" && ArraySize(p) >= 3)
     {
      double newSL = NormalizeDouble(StringToDouble(p[2]), (int)SymbolInfoInteger(sym, SYMBOL_DIGITS));
      if(curSL != 0 && (buy ? newSL <= curSL : newSL >= curSL))
         return 1; // only ever move the stop in your favour
      if(buy ? newSL >= closePx - stops : newSL <= closePx + stops)
        {
         Note("Could not move the stop of " + IdStr(id) + " to " + Px(newSL) + ": too close to the price.", "warn");
         return 1;
        }
      if(trade.PositionModify(t, newSL, curTP))
        {
         SendNote("Moved the stop of " + IdStr(id) + " to " + Px(newSL) + ".", "info");
         return 1;
        }
      Note("Move stop failed for " + IdStr(id) + ": " + trade.ResultRetcodeDescription() + ". Retrying.", "error", "mv-" + IdStr(id));
      return 0;
     }
   if(what == "CLOSE")
     {
      string reason = ArraySize(p) >= 3 ? p[2] : "manager";
      if(trade.PositionClose(t))
        {
         SendNote("Closed " + IdStr(id) + " early (" + reason + ").", "info");
         return 1;
        }
      Note("Close failed for " + IdStr(id) + ": " + trade.ResultRetcodeDescription() + ". Retrying.", "error", "cl-" + IdStr(id));
      return 0;
     }
   return 1;
  }

//+------------------------------------------------------------------+
// Reports closes (stop loss, take profit, manual or robot) to the website's journal straight away.
void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
  {
   if(trans.type != TRADE_TRANSACTION_DEAL_ADD)
      return;
   if(!HistoryDealSelect(trans.deal))
      return;
   long entry = HistoryDealGetInteger(trans.deal, DEAL_ENTRY);
   if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY)
      return;
   ulong posId = (ulong)HistoryDealGetInteger(trans.deal, DEAL_POSITION_ID);
   if(!InList(g_tracked, posId) && (ulong)HistoryDealGetInteger(trans.deal, DEAL_MAGIC) != Magic)
      return;
   ReportCloseFromHistory(posId);
  }
//+------------------------------------------------------------------+
