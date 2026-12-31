'use strict';
// A direct post, not its media viewer, analytics, likes or a profile page.
globalThis.readxStatusId=href=>{
  const match=/^https:\/\/x\.com\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{1,19})\/?(?:[?#].*)?$/i.exec(href);
  return match && BigInt(match[1])<=18446744073709551615n ? match[1] : '';
};

// History and its Likes tab use timeline rows, never a detail post ID.
globalThis.readxHistory=href=>/^https:\/\/x\.com\/i\/history(?:\/likes)?\/?(?:[?#].*)?$/.test(href);
