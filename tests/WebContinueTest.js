/*
 * The Continue watching tab's list in web/data.js: Trakt/Jellyfin progress first (with its episode tag), then the
 * titles last opened from the home screen (fmtv.recent); only apps on the TV; newest first, once per title.
 * Run by tools/test-web.sh.
 */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');

function load(store, apps) {
  var mem = store || {}, save = mem;
  var sandbox = {
    window: {CONFIG: {}},
    navigator: {language: 'en-US'},
    localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(save, k) ? save[k] : null; },
      setItem: function (k, v) { save[k] = String(v); }
    },
    I18N: {lang: 'en', base: 'en', locale: function () { return 'en-US'; }, name: function (s) { return s; }, digits: String},
    TV: {name: 'webos', zone: function () { return 'Europe/Madrid'; }},
    XMLHttpRequest: function () {},
    setTimeout: function () { return 0; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'data.js'), 'utf8'), sandbox, {filename: 'web/data.js'});
  sandbox.Data.setApps(apps || [{id: 'netflix', title: 'Netflix'}, {id: 'amazon', title: 'Prime Video'}]);
  return {Data: sandbox.Data, mem: mem};
}

var failures = 0;
function expect(actual, want, label) {
  if (JSON.stringify(actual) === JSON.stringify(want)) return;
  failures++;
  console.error('FAIL ' + label + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(want));
}
function titles(list) { return list.map(function (p) { return p.title + ' (' + p.kind + ':' + p.id + ')'; }); }

// Trakt's next episode / paused title comes first, with its episode tag; a local title opened from here follows it.
var progress = {id: 4607, kind: 'tv', title: 'Lost', backdrop: '/lost.jpg', poster: '/lost-p.jpg', tag: 'Up next: S2 E5',
  meta: 'Up next: S2 E5 · Series · Drama · Netflix', mine: 'progress', app: 'netflix', detailed: true};
var p = load({'fmtv.prefs': JSON.stringify({}), 'fmtv.recs': JSON.stringify({picks: [progress]})});
p.Data.noteOpened({id: 603, kind: 'movie', title: 'The Matrix', backdrop: '/matrix.jpg', poster: '/matrix-p.jpg',
  meta: 'Action · 2 h 16 min · Netflix', app: 'netflix', detailed: true});
var list = p.Data.continueWatching();
expect(titles(list), ['Lost (tv:4607)', 'The Matrix (movie:603)'], 'progress first, then the title opened from here');
expect(list[0].meta, 'Up next: S2 E5 · Series · Drama · Netflix', 'the live progress keeps its next-episode tag');
expect(JSON.parse(p.mem['fmtv.recent']).length, 1, 'the opened title is kept on the TV');
expect('at' in JSON.parse(p.mem['fmtv.recent'])[0], false, 'no time kept with it');

// Opening the same title again moves it to the front; more than 12 drops the oldest; the progress pick strips its old tag
// from the local copy, and the live progress stays the one shown for that key.
p.Data.noteOpened(progress);
var recent = JSON.parse(p.mem['fmtv.recent']);
expect(recent[0].title, 'Lost', 'opened again: the newest first');
expect(recent[0].meta, 'Series · Drama · Netflix', 'the progress tag is not kept as a stale local meta');
expect(titles(p.Data.continueWatching()), ['Lost (tv:4607)', 'The Matrix (movie:603)'], 'one card per title: the live progress');
for (var i = 1; i <= 14; i++) p.Data.noteOpened({id: 1000 + i, kind: 'movie', title: 'Movie ' + i, backdrop: '/b.jpg', app: 'netflix'});
recent = JSON.parse(p.mem['fmtv.recent']);
expect(recent.length, 12, 'keeps the newest 12');
expect(recent[0].title, 'Movie 14', 'the newest is first');
expect(recent[11].title, 'Movie 3', 'the oldest two went');

// An app that isn't on the TV (or was switched off) is left out; a pick with no app isn't kept at all.
var q = load({'fmtv.prefs': JSON.stringify({}), 'fmtv.recent': JSON.stringify([
  {id: 1, kind: 'tv', title: 'On Prime', backdrop: '/b.jpg', app: 'prime', detailed: true},
  {id: 2, kind: 'tv', title: 'Gone app', backdrop: '/b.jpg', app: 'hulu', detailed: true},
  {id: 3, kind: 'tv', title: 'No backdrop', app: 'netflix', detailed: true}
])});
expect(titles(q.Data.continueWatching()), ['On Prime (tv:1)'], 'only titles on the TV, with a picture');
q.Data.noteOpened({id: 4, kind: 'tv', title: 'No app', backdrop: '/b.jpg'});
expect(JSON.parse(q.mem['fmtv.recent']).length, 3, 'a pick with no app is not kept');

// No progress and no recent: the tab has nothing to show.
var empty = load({});
expect(empty.Data.continueWatching().length, 0, 'nothing to continue');

if (failures) process.exit(1);
console.log('WebContinueTest: all checks passed.');
