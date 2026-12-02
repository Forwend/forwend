/** A route's address without its scheme, as a merchant reads it. */
export const routeAddress = (url: string) => url.replace(/^https?:\/\//, "");
