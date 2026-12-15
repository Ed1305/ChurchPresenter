// Each entry runs once, in order; PRAGMA user_version records how far we got.
export const MIGRATIONS: string[] = [
  /* 1: initial schema (see replica/architecture.md) */ `
CREATE TABLE themes (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, data TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE songs (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, alternate_title TEXT NOT NULL DEFAULT '',
  verses TEXT NOT NULL, verse_order TEXT NOT NULL DEFAULT '',
  copyright TEXT NOT NULL DEFAULT '', ccli_number TEXT NOT NULL DEFAULT '', comments TEXT NOT NULL DEFAULT '',
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX songs_title ON songs(title COLLATE NOCASE);
CREATE INDEX songs_theme ON songs(theme_id);
CREATE VIRTUAL TABLE songs_fts USING fts5(song_id UNINDEXED, title, alternate_title, lyrics, authors, tokenize='unicode61 remove_diacritics 2');

CREATE TABLE authors (id TEXT PRIMARY KEY, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', display_name TEXT NOT NULL UNIQUE);
CREATE TABLE song_authors (
  song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES authors(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (song_id, author_id)
);
CREATE INDEX song_authors_author ON song_authors(author_id);
CREATE TABLE topics (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE song_topics (
  song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE RESTRICT, PRIMARY KEY (song_id, topic_id)
);
CREATE INDEX song_topics_topic ON song_topics(topic_id);
CREATE TABLE songbooks (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, publisher TEXT NOT NULL DEFAULT '');
CREATE TABLE song_songbooks (
  song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  songbook_id TEXT NOT NULL REFERENCES songbooks(id) ON DELETE RESTRICT,
  entry TEXT NOT NULL DEFAULT '', PRIMARY KEY (song_id, songbook_id)
);
CREATE INDEX song_songbooks_book ON song_songbooks(songbook_id);

CREATE TABLE bibles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, abbreviation TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en','fr','other')),
  copyright TEXT NOT NULL DEFAULT '', permissions TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE bible_books (
  bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
  book_ref INTEGER NOT NULL CHECK (book_ref BETWEEN 1 AND 66),
  name TEXT NOT NULL, chapters INTEGER NOT NULL, PRIMARY KEY (bible_id, book_ref)
);
CREATE TABLE bible_verses (
  bible_id TEXT NOT NULL REFERENCES bibles(id) ON DELETE CASCADE,
  book_ref INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL,
  PRIMARY KEY (bible_id, book_ref, chapter, verse)
) WITHOUT ROWID;
CREATE VIRTUAL TABLE bible_fts USING fts5(text, bible_id UNINDEXED, book_ref UNINDEXED, chapter UNINDEXED, verse UNINDEXED, tokenize='unicode61 remove_diacritics 2');

CREATE TABLE custom_slides (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, slides TEXT NOT NULL, credits TEXT NOT NULL DEFAULT '',
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX custom_slides_title ON custom_slides(title COLLATE NOCASE);

CREATE TABLE media (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('image','audio','video')),
  name TEXT NOT NULL, path TEXT NOT NULL, group_name TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX media_kind ON media(kind, group_name);

CREATE TABLE services (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, service_date TEXT,
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE service_items (
  id TEXT PRIMARY KEY, service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('song','bible','custom','image','media')),
  ref_id TEXT, title TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL, payload TEXT NOT NULL
);
CREATE INDEX service_items_service ON service_items(service_id, position);

CREATE TABLE saved_alerts (id TEXT PRIMARY KEY, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE detections (
  id TEXT PRIMARY KEY, service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
  spoken_text TEXT NOT NULL, language TEXT NOT NULL CHECK (language IN ('en','fr')),
  book_ref INTEGER NOT NULL, chapter INTEGER NOT NULL, verse_from INTEGER, verse_to INTEGER,
  confidence REAL NOT NULL,
  action TEXT NOT NULL DEFAULT 'none' CHECK (action IN ('none','previewed','live','added','dismissed')),
  detected_at TEXT NOT NULL
);
CREATE INDEX detections_service ON detections(service_id, detected_at);
CREATE TABLE song_usage (id TEXT PRIMARY KEY, song_id TEXT REFERENCES songs(id) ON DELETE SET NULL, title TEXT NOT NULL, used_at TEXT NOT NULL);
CREATE INDEX song_usage_time ON song_usage(used_at);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`,
  /* 2: background audio linked to a song (a backing track) */ `
ALTER TABLE songs ADD COLUMN audio_path TEXT;
`,
  /* 3: scripture that went live, kept so it can be shown again (the Bible tab's "Read" list) */ `
CREATE TABLE shown_history (id TEXT PRIMARY KEY, title TEXT NOT NULL, item TEXT NOT NULL, shown_at TEXT NOT NULL);
CREATE INDEX shown_history_time ON shown_history(shown_at);
`
]
