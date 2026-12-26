/** Read bounded cursor pages until enough matching messages have been found. */
export async function collectPending<T>(
  readPage: (after?: T) => Promise<T[]>,
  matches: (row: T) => boolean,
  limit: number,
) {
  const pending: T[] = [];
  let last: T | undefined;
  while (pending.length < limit) {
    const rows = await readPage(last);
    if (!rows.length) break;
    for (const row of rows) {
      last = row;
      if (matches(row)) pending.push(row);
      if (pending.length >= limit) break;
    }
  }
  return { pending, last };
}