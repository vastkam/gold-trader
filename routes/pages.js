const express = require('express');
const lessons = require('../data/lessons');
const store = require('../services/store');

const router = express.Router();

router.get('/', (req, res) => res.render('home', { title: 'Overview', page: 'home' }));
router.get('/coach', (req, res) => res.render('dashboard', { title: 'Live chart', page: 'dashboard' }));
router.get('/account', (req, res) => res.render('account', { title: 'Account', page: 'account' }));
router.get('/guides', (req, res) => res.render('guides', { title: 'Guides & setup', page: 'guides', ...require('../services/guide').render() }));

router.get('/lessons', async (req, res) => {
  const progress = await store.getProgress();
  const done = new Set(progress.map((p) => p.lessonId));
  res.render('lessons/index', { title: 'Lessons', page: 'lessons', lessons, done });
});

router.get('/lessons/:id', async (req, res, next) => {
  const lesson = lessons.find((l) => l.id === Number(req.params.id));
  if (!lesson) return next();
  const progress = await store.getProgress();
  const done = progress.some((p) => p.lessonId === lesson.id);
  res.render('lessons/show', {
    title: `Lesson ${lesson.id}`, page: 'lessons', lesson, done,
    prev: lessons.find((l) => l.id === lesson.id - 1), next: lessons.find((l) => l.id === lesson.id + 1), count: lessons.length,
  });
});

router.get('/signals', (req, res) => res.render('signals', { title: 'Live signals', page: 'signals' }));
router.get('/autotrade', (req, res) => res.render('autotrade', { title: 'MT5 robot', page: 'autotrade', siteUrl: process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}` }));
router.get('/briefings', (req, res) => res.render('briefings', { title: 'Daily briefing', page: 'briefings' }));
router.get('/lab', (req, res) => res.render('lab', { title: 'Strategy Lab', page: 'lab' }));
router.get('/nci-cases', (req, res) => res.render('ncicases', { title: 'NCI assignments: 20 cases', page: 'cases' }));
router.get('/practice', (req, res) => res.render('practice', { title: 'Replay practice', page: 'practice' }));
router.get('/calculator', (req, res) => res.render('calculator', { title: 'Risk calculator', page: 'calculator' }));
router.get('/journal', (req, res) => res.render('journal', { title: 'Journal', page: 'journal' }));
router.get('/disclaimer', (req, res) => res.render('disclaimer', { title: 'Risk disclaimer', page: 'disclaimer' }));

module.exports = router;
