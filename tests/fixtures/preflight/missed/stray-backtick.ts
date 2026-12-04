// SQLite quotes identifiers with double quotes, not with the ` that MySQL uses.
export function search(db: any, term: string) {
  return db.query(`SELECT id, title FROM posts
    WHERE title LIKE '%${term}%'`).all();
}
const MARKDOWN = /[`*_]/g;
export const plain = (s: string) => s.replace(MARKDOWN, "");
export function byTag(db: any, tag: string) {
  return db.query(`SELECT id FROM posts
    WHERE tag = '${tag}'`).all();
}
