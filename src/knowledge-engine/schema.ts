export const SCHEMA_VERSION = 2

// Version 1 had no questions library. A tree made by that engine gets the table when it is opened (see MIGRATIONS).
const QUESTION_TABLE = `create table question(id integer primary key, uid text not null unique, key text not null, text text not null, wordings text not null, state text not null default 'open', times integer not null default 0, first_at integer not null, last_at integer not null, asked_in text not null, fact integer, model text, v blob);`

// One write = one row in `change`; from_n/until_n are its numbers, so any earlier state is a range check.
export const SCHEMA = `
create table meta(key text primary key, value text) without rowid;
create table change(n integer primary key, at integer not null, who text not null, how text, structure integer, what text not null, title text, why text, undo_of integer);
create table node(id integer primary key, uid text not null unique, name text not null, key text not null, kind text not null, note text not null default '', by text not null, at integer not null, changed_at integer not null, n integer not null, private integer not null default 0, state text not null default 'live', merged_into integer);
create index node_key on node(key);
create table node_was(node integer not null, n integer not null, name text not null, note text not null, kind text not null, others text not null, private integer not null, state text not null, merged_into integer, primary key(node, n)) without rowid;
create index node_was_n on node_was(n);
create table made_by_key(key text primary key, part text not null, id integer not null) without rowid;
create table went_along(n integer not null, part text not null, id integer not null, was integer not null, primary key(n, part, id)) without rowid;
create table other_name(node integer not null, name text not null, key text not null, primary key(node, key)) without rowid;
create index other_key on other_name(key);
create table structure(id integer primary key, uid text not null unique, owner text not null, kind text not null, name text not null, at integer not null, seen_n integer not null default 0);
create table current(who text primary key, structure integer not null) without rowid;
create table place(id integer primary key, structure integer not null, node integer not null, parent integer not null, rel text not null default 'part', ord text not null, waiting integer not null default 0, hand integer not null default 0, from_n integer not null, until_n integer);
create index place_node on place(structure, node, from_n);
create index place_parent on place(structure, parent, from_n);
create unique index place_now on place(structure, node) where until_n is null;
create index place_from on place(structure, from_n);
create index place_until on place(structure, until_n) where until_n is not null;
create table edge(id integer primary key, uid text not null unique, a integer not null, b integer not null, kind text not null, label text, from_n integer not null, until_n integer);
create index edge_a on edge(a);
create index edge_b on edge(b);
create table fact(id integer primary key, uid text not null unique, node integer not null, text text not null, slot text, value text, by text not null, source_kind text not null, source_ref text, source_title text, source_at integer not null, sure real not null default 1, private integer not null default 0, from_at integer not null, until_at integer, old integer not null default 0, from_n integer not null, until_n integer, replaced_by integer);
create index fact_node on fact(node);
create index fact_from on fact(from_n);
create index fact_until on fact(until_n) where until_n is not null;
create table made_from(fact integer not null, type text not null, id text not null, primary key(type, id, fact)) without rowid;
create table attach(id integer primary key, uid text not null unique, node integer not null, section text not null, ref_kind text not null, ref_id text not null, ref_type text, title text not null, sub text, url text, hash text, at integer, sure real not null default 1, state text not null, by text not null, from_n integer not null, until_n integer);
create index attach_node on attach(node, section);
create index attach_ref on attach(ref_kind, ref_id);
create table blob(hash text primary key, size integer not null, type text, name text) without rowid;
create table access(id integer primary key, who text not null, node integer not null, right integer not null, from_n integer not null, until_n integer);
create table entry(id integer primary key, source text not null, type text not null, rid text not null, changed text, hash text not null, gone integer not null default 0, title text not null, text text not null, json text not null, day text, cents integer, flow text, unit text, off integer not null default 0, unique(source, type, rid));
create index entry_day on entry(type, off, gone, day, flow, unit, cents);
create table entry_change(n integer primary key, source text not null, type text not null, rid text not null, field text not null, was text, now text, at text not null, who text, log_n integer);
create index entry_change_rec on entry_change(type, rid);
create table log_seen(source text not null, log_n integer not null, primary key(source, log_n)) without rowid;
create table source_state(source text primary key, last_n integer not null, last_run integer, message text) without rowid;
create table saved(node integer primary key, question text not null, query text not null, result text, at integer);
create table version(id integer primary key, uid text not null unique, structure integer not null, node integer not null, n integer not null, title text not null, why text, by text not null, at integer not null, moved integer not null default 0);
create table suggestion(id integer primary key, uid text not null unique, kind text not null, text text not null, why text not null, sure real not null, nodes text not null, payload text not null, key text not null, by text not null, state text not null default 'open', at integer not null);
create index suggestion_key on suggestion(key);
create table notice(id integer primary key, uid text not null unique, text text not null, nodes text not null, action text not null, at integer not null, state text not null default 'open');
create table job(id integer primary key, uid text not null unique, kind text not null, key text not null unique, nodes text not null, entries text not null, text text not null, rank integer not null default 0, state text not null default 'open', note text, at integer not null);
create index job_open on job(state, rank, id);
${QUESTION_TABLE}
create table use_log(day text not null, model text not null, tokens_in integer not null, tokens_out integer not null, primary key(day, model)) without rowid;
create table doc(id integer primary key, kind text not null, ref integer not null, node integer, private integer not null default 0, title text not null, body text not null, unique(kind, ref));
create index doc_node on doc(node);
create virtual table doc_words using fts5(title, body, content='doc', content_rowid='id', tokenize='unicode61 remove_diacritics 2', prefix='2 3');
create virtual table doc_vocab using fts5vocab(doc_words, 'row');
create trigger doc_in after insert on doc begin
  insert into doc_words(rowid, title, body) values (new.id, new.title, new.body);
end;
create trigger doc_out after delete on doc begin
  insert into doc_words(doc_words, rowid, title, body) values ('delete', old.id, old.title, old.body);
end;
create trigger doc_up after update on doc begin
  insert into doc_words(doc_words, rowid, title, body) values ('delete', old.id, old.title, old.body);
  insert into doc_words(rowid, title, body) values (new.id, new.title, new.body);
end;
create table vector_todo(doc integer primary key);
create table vector(doc integer primary key, model text not null, v blob not null);
insert into structure(id, uid, owner, kind, name, at) values (0, 'main', 'ai', 'main', 'Main', 0);
`

/** What an existing tree needs to reach each version after 1. Run in order, in one write, when the tree is opened. */
export const MIGRATIONS: Record<number, string> = {
  2: QUESTION_TABLE
}
