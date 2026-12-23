// Each open phone sheet owns one history entry, so the back gesture closes the sheet and not the page under it.
// A sheet closed in another way leaves its entry in place: a step back here would cancel a page that is still loading.
const SHEET = "fwSheet"; // on a sheet's entry: how many sheets were open
const UNDER = "fwUnder"; // on the entry right under a sheet's: the same page

const open: { close: () => void }[] = [];
let shown = ""; // the page's URL under the open sheets

const depth = (): number => window.history.state?.[SHEET] ?? 0;

const mark = (under: boolean) =>
  window.history.replaceState({ ...window.history.state, [UNDER]: under }, "");

function onPop() {
  const under = window.history.state?.[UNDER] === true;
  if (under) mark(false);
  const top = open.pop();
  if (top) {
    if (window.location.href !== shown) replaceUrl(shown);
    top.close();
  } else if (under) {
    // Back from the entry a closed sheet left: the page has not changed yet, so go on to the one before it.
    window.history.back();
  }
}

if (typeof window !== "undefined") window.addEventListener("popstate", onPop);

/** Changes the page's URL in place. A change made in a sheet stays when Back closes the sheet. */
export function replaceUrl(url: string) {
  shown = new URL(url, window.location.href).href;
  const sheet = depth();
  // The router follows only a state that is not its own, so of the entry's state just the sheet's part is passed on.
  window.history.replaceState(sheet > 0 ? { [SHEET]: sheet } : null, "", url);
}

/** Call when a sheet opens; the function it returns is for when the sheet has closed. */
export function holdSheetEntry(close: () => void): () => void {
  const entry = { close };
  open.push(entry);
  shown = window.location.href;
  if (depth() < open.length) {
    mark(true);
    window.history.pushState({ ...window.history.state, [UNDER]: false, [SHEET]: open.length }, "");
  }
  return () => {
    const at = open.indexOf(entry);
    if (at >= 0) open.splice(at, 1);
  };
}
