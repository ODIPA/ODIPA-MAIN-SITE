// Sent with every admin request. The server accepts a signed-in admin only when
// this header is present, which another website cannot add.
export const ADMIN_HEADERS = { 'x-admin-session': '1' }
export const SIGNED_OUT = 'You are signed out or not an admin. Reload the page and sign in again.'
