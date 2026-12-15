const mongoose = require('mongoose');

const TradeSchema = new mongoose.Schema(
  {
    openedAt: { type: Date, default: Date.now },
    direction: { type: String, enum: ['BUY', 'SELL'], required: true },
    timeframe: { type: String, default: '1h' },
    entry: { type: Number, required: true },
    stop: { type: Number, required: true },
    target: { type: Number, required: true },
    exit: { type: Number, default: null },
    lots: { type: Number, default: 0.01 },
    contract: { type: Number, default: 100 }, // oz per lot: 100 standard, 1 Exness Cent
    status: { type: String, enum: ['open', 'win', 'loss', 'breakeven'], default: 'open' },
    pnl: { type: Number, default: 0 },
    rMultiple: { type: Number, default: 0 },
    rulesFollowed: { type: [String], default: [] },
    emotion: { type: String, default: 'calm' },
    notes: { type: String, default: '' },
    isPaper: { type: Boolean, default: true },
    initialStop: { type: Number, default: null }, // original stop, so R stays correct after moving the stop
    source: { type: String, default: 'manual' }, // manual | signal
    signalId: { type: String, default: '' },
    eaTicket: { type: String, default: '' }, // MT5 position ticket when the robot opened it
  },
  { timestamps: true }
);

module.exports = mongoose.model('Trade', TradeSchema);
