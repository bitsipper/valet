// Which closet this copy of Valet belongs to. Only the live address uses the real one. Every other address is the dev copy,
// with its own tables, photo bucket and server function, so nothing tried there can touch the real clothes.
export const place = host => { const dev = host !== 'bitsipper.github.io'; return { DEV: dev, TABLE: dev ? 'dev_records' : 'records', BUCKET: dev ? 'photos-dev' : 'photos', FUNCTION: dev ? 'valet-dev' : 'valet' }; };
export const { DEV, TABLE, BUCKET, FUNCTION } = place(globalThis.location?.hostname);
export const CLOUD = 'https://tojmshajldcwlxrvjqeg.supabase.co';
export const PUBLIC_KEY = 'sb_publishable_1MDjvxbs0reu0bw1_Fw0IQ_204Dme_P'; // public by design, it opens nothing without a sign-in
