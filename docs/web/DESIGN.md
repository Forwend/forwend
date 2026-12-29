# Design

Direction: Signal (PROJECT D-113): white and near-black neutrals, one grotesk, a lime main action, olive marks.
Use `/kit` for the implemented components. This file owns visual use; token source owns values:
[colors and sizes](../../packages/design-tokens/src/tokens.css), [themes](../../packages/design-tokens/src/theme.css),
[base styles](../../packages/design-tokens/src/base.css). Do not copy token values into documentation.

Read only the sections your change touches. Any new control also needs
[Theme and behavior](#theme-and-behavior): touch targets, focus and accessibility.

| Section | Covers |
|---|---|
| [Composition](#composition) | The landing: hero, sections, steps, glass, phone navigation |
| [Type and color](#type-and-color) | Fonts, money and address type, role tokens, status colors, surfaces, fields |
| [Controls](#controls) | Heights, buttons, segmented controls, selects, search, toolbars, forms, settings rows |
| [App shell](#app-shell) | `/app`: sidebar, header, search, sheets, panels, overviews, charts, lists, tables, first run, onboarding, the invoice forms, money actions, toasts |
| [Checkout](#checkout) | The pay page `/pay/<token>` and its embed, PDF links, the confirming row, the owner's invoice page |
| [API docs](#api-docs) | The public developer docs `/docs` |
| [Emails](#emails) | The email layout |
| [Theme and behavior](#theme-and-behavior) | Empty lists, theme, loading, motion, touch targets, accessibility, width checks |
| [Interaction and device rules](#interaction-and-device-rules) | [Phones](#phones), phone titles, Receive, Send, safe areas, skip link |

## Composition

- The app icon and favicons retain the brand mark on an ink tile.
- The landing and sign-in are light only, with no theme switch.
  - Their root sets `data-theme="light"`. The saved theme and `<html>` stay as the visitor chose.
  - While one of them is mounted, `html:has(.ss)` makes the canvas light. The rule ends when the page unmounts.
  - Every style is scoped under the root's `.ss` class, so no other page sees it.
- Both pages share one look: a white ground, hairline rails, an olive accent ramp and generated terrain and topographic art.
  - Page grounds stay white: the page, the bar, the hero around the card, the footer and the sign-in sky.
  - Topographic lines and the footer wordmark are thin grey lines. The art and the product previews keep the olive ramp.
  - Headings use DM Sans and body text Inter, through next/font, at weights 400 to 600.
  - Only DM Sans is preloaded; Inter swaps in later. Code uses the app's mono face.
  - Real product parts inside keep the app's own type: the page's element rules skip `.app-ui`.
  - Spacing uses a 4 px scale (`--s-1` to `--s-24`). Radii use the `--r-*` steps.
  - Sections pad 96 px (64 px on phones). A heading block sits 48 px above its content.
- The header is a plain bar, with the logo at the left edge of the content column.
  - Sign-in renders the same bar (`NavBar`) with only the logo, in the same place to the pixel.
- Navigation: Get paid (a menu of the four ways), Use cases, Docs, Sign in and Create account.
  - The Get paid menu opens on hover or click in one fade and lift, with no blur behind it.
  - Each way carries the app sidebar's icon, 16 px in a quiet tone, on its title's line.
  - Where the menu button shows (820 px and narrower), the bar keeps only the logo and that button.
  - The button's two bars turn into a cross while the menu is open.
- The phone menu is a full-height panel under the bar, on the page ground.
  - Large DM Sans links come first: the Get paid ways with their icons, then Use cases and Docs. No arrows.
  - Create account (primary) and Sign in sit full width at its foot.
  - Its rows rise in one after another; reduced motion shows them at once.
  - Focus stays between the menu button and the panel's links while it is open.
  - Escape closes it and returns focus to the menu button. The page behind does not scroll.
- The hero has two takes on a terrain frame: "Money moves." and "You move forward.".
  - Both takes share one grid cell, so a swap never moves the layout.
  - At the top of the page they take turns every 3.4 s, in a crossfade that only fades and lifts.
  - One CSS animation times the turns. It pauses when the tab is hidden or the hero is off screen.
  - Scrolling snaps the frame into a card behind "move", and the second take holds.
  - On phones each snapped word fades out as it nears the bar, so none shows through it.
  - Back at the top, the turns start again.
  - Screen readers get one heading, "Money moves. You move forward."; the animated words are hidden from them.
  - With reduced motion, or before scripts run, the second take shows still.
- A strip at the foot of the frame names the live tokens and networks. One sentence and three figures follow.
  - Each item is the brand mark at one size, in full color with no disc, and the name.
  - The strip moves at a constant speed by transform, and pauses on hover and away from the top.
- Sections follow with no numbers: ways to get paid, a statement, cross-chain payments, use cases, the overview, questions.
  - Ways to get paid is an auto-advancing list beside a real preview of each way.
  - Cross-chain payments is a bento: flow lanes through NEAR Intents, a real payment journey, a coin and a bar chart.
  - The lanes start at ETH on Arbitrum, USDT on Tron and SOL on Solana, as token marks with network badges.
  - A soft light runs each lane into NEAR Intents in turn, then on to USDC on Base, which pulses on arrival.
  - The lanes are SVG and CSS. Under 520 px they stack top to bottom; reduced motion shows them still.
  - Use cases switch between four profiles with the kit's `Tabs`.
    - Each shows three facts, a link at the card's foot and a real preview.
  - Freelancers see an invoice, merchants a checkout, developers code with webhook events, personal a receive screen.
  - The overview is the real merchant overview in a browser frame, with a Sample data tag.
  - The frame sits centered, with one padding on top, on both sides and above the caption strip.
  - The overview fades out at the frame's foot, and the strip is clipped to the card's corners.
  - A dark card with Create account closes the page.
- Product previews are real components with sample data, and never call the API or need a signed-in user.
  - Each is inert and one image to assistive technology, named "Example …, with sample data".
- The footer lists Product, Developers, Account and Legal links over an outlined wordmark.
  - It shows no social buttons until the accounts exist.
- Sign-in keeps all authentication behavior and its form (`SignInForm`), centered under the bar.
  - Under the buttons, one small centered line links the Terms and the Privacy Policy (D-130).
  - On larger screens topographic lines frame the form.
  - A range of light olive ridges, drawn in code, runs edge to edge at the foot on every screen.
  - It shrinks on short screens, so the page never scrolls and the form and Terms line stay clear.
  - Decorative art does not receive pointer input.
- The 404 and route error pages reuse `SignInFrame`: the same bar, topographic lines, centered column and olive ridges.
  - The 404 leads with a large 404 in the display face, the heading, one line, and a full-width Back to Forwend.

## Type and color

- Hanken Grotesk sets every heading, the UI, body text and money; the display role reuses it.
  - Its latin and latin-ext files load on demand with swap, so routes never preload unused extended Latin subsets.
  - Until then its fallback is Arial, or Liberation Sans or Arimo where Arial is missing, sized to Hanken.
  - Large headings use the medium weight with tight tracking (the `text-hero` and `text-section` roles carry it).
  - Geist Mono only for addresses, hashes, contract links, raw base units, keyboard hints and code.
  - Geist Mono loads on demand with optional display, so a late file never rewraps code or addresses.
  - Money uses tabular figures everywhere: medium weight in rows, medium and tight for headline figures.
- No eyebrow labels or tracked uppercase kickers.
- Neutrals are white and near-black with true greys: no green tint in grounds, lines or text.
- No thin horizontal bars: never a share bar, a progress bar, or a line of step segments, on any screen.
  - A share is its percent in text, or a slice, a column or a square of a real chart.
  - Progress is a ring or a spinner, with its count in words ("Step 2 of 4", "Received X of Y").
  - A hairline that divides content, or joins the marks of a step row, is not such a bar.
- Lime (`brand`) is the fill of a view's main action and nothing else. Its olive edge keeps it crisp on white.
  - One lime action per view where possible; the header's Receive is the app's standing one.
- Olive (`accent`) marks focus rings, a switch that is on, the current step and a chosen option's check.
  In dark mode the same role takes the lime.
- Links that lead to another record are underlined ink (`RecordLink`), never colored text.
- Success, warning, error and information use their matching text/background token pairs. Art never becomes a UI color.
- Sending, detected and confirming are pending: a neutral badge with a turning icon, never a success color.
  Only paid, In wallet and a confirmed transfer look done.
- Panels and fields are flat with hairlines. Menus, toasts and the sample receipt float with soft shadows.
- Fields share one edge (the `field` tokens): quiet at rest, a gray step toward the ink with a faint ring on focus,
  no hover change. A field's action button takes the field's height.
- A disabled field keeps the surface background, with a lighter border and text.

## Controls

- Tooltips opened by keyboard focus stay visible while their trigger scrolls into view. Blur, Escape and outside taps dismiss them.

Every control comes from `@forwend/ui-web`; a link that looks like a button uses `buttonClasses`.

- One height scale: 32px (`sm`) in dense rows and panel headers, 40px (`md`, the default) in toolbars, the header,
  fields and forms, 48px (`lg`) for the actions of a standalone screen (sign-in, first run, checkout).
  On touch screens fields grow to 44px and every control's hit area reaches 44px. Phones add a step (see [Phones](#phones)).
- Buttons, fields and icon buttons are rounded rectangles (`radius-md`, 10px); panels use `radius-lg` (16px).
- Pills are only for avatars, dots, the round money actions, and the tracks of segmented controls and tabs.
  Phones use square tiles for the avatars and money actions.
- Primary is the lime fill with ink text and an olive inset edge. Secondary is the surface with a hairline and no
  lift; dark grounds use the strong line. Ghost has no edge until hovered. Icon buttons tint whatever lies under
  them with the ink on hover and press, so they read the same on a page, a card or a filled row. Anything pressed
  (a nav row, a search trigger) goes one small step past its hover toward the ink, never into a dark well.
- A segmented control is a recessed pill track (`surface-2`) with the chosen option on a raised pill.
  - The raised pill is the surface with a soft shadow in light mode, and a lighter step of the track in dark mode.
  - It slides to a new choice: `transform` and `width`, on `duration-slow` and `ease-out`.
  - It is placed at once on the first paint and after a resize or font swap, and moves at once under reduced motion.
  - Until the page's script runs, the chosen option raises itself, so the server's HTML already shows the choice.
  - With room, every segment is as wide as the widest label; short of room, each shrinks to its own label first.
  - It holds a few short options: a chart range, Transactions' direction (All, In, Out) and a choice inside a form.
  - It is 40px in toolbars and forms, and 32px beside a chart or in a panel's header.
  - If it still can't fit, the track scrolls sideways, fading at the edge that has more (a scroll-driven mask).
  - The raised pill sits inside the track, so it scrolls with the options.
  - Phones show the same track and pill, 44px tall, and the options share the full width.
  - With more than four options, a phone shows a select menu instead.
- Tabs (`Tabs`) that switch panels in place use the same track and sliding pill, at 40px; on phones 44px and full width.
- A longer choice (the status of payments, invoices, requests and activity) is a select menu: a secondary button showing the
  choice with its icon (and the filter's name from small screens up), opening a menu of every option.
  - An option can sit in under the one above it (`nested`), as a store under its profile. A long list scrolls.
  - Each option has its status pill's label and icon: Waiting for payment a circle, Paid a check, Closed unpaid a clock,
    Canceled a ban.
- A long list to choose from (a country, a saved client) is a search select (`ComboboxField`): the field looks like a
  select and opens a panel under it with a search box over the options; typing narrows them, ignoring letter case and
  accents ("cote" finds Côte d'Ivoire), arrow keys move, Enter picks and Escape closes. A short list (a network, a
  token) stays a select.
  - The panel opens below the field, or above it when there is more room there, inside any scrolling form or dialog.
  - Its list shrinks to fit that room, but always shows at least three and a half rows.
  - The saved client picker searches through the API (R-177): the first 20 by name, then the first 20 matches.
  - Its search reaches the API 300 ms after the last key; there it ignores letter case but not accents.
  - Until the answer comes, the list says Searching… and Enter waits. A failed search says so.
  - The picked client's name stays on the field; it is never a row of a search that didn't find it.
- The Clients list loads 20 at a time with Show more, and its search, kept in `?q`, goes to the API.
  - The API's search ignores letter case but not accents, as on Jobs.
- Accepted assets (Settings and a store's form) use one selector (`AssetSelection`, `shared/components/chains`).
  - One row per asset with a tri-state checkbox, "n of m networks" and an expand control; each network below it is its
    own exact contract, shown shortened with the full address as its title.
  - A summary line says what is accepted ("Accepting USDC on 3 networks and OUSD on 1 network.").
  - Search matches the name, the network or the contract; All or Selected narrows the list.
  - It renders 30 assets and 12 networks at a time with Show more, so thousands of pairs keep a small page.
- Search is a soft filled field without an outline at rest, with a clear button once it holds text: the list search
  fields and both header search triggers.
- A list's toolbar (Invoices or Requests, Activity, Transactions, Payments): the search on the left, the filters beside
  it, the actions at the row's end.
- On phones a list's search and its filter share one row (`ListToolbar`, `ListFilters`).
  - Filter menus fold into one icon button with a count. It opens a sheet with each filter's choices as chips.
  - A chip applies at once, and the list behind updates. With a single filter, a tap also closes the sheet.
  - The first chip of a filter, All, clears it.
- A form ends with its primary action, then Cancel or Skip as a ghost button.
  - On phones the bar on top closes the form, and only the main action stays at the foot.
- A setting that applies when flipped is a row in a panel: what it does on the left, the switch at the row's end and
  a quiet line under it. On, the switch's thumb is the lightest thing on it in both themes (white on the olive
  `accent`, the ink on the lime in dark mode); off, it is the quiet gray.
- A setting in a form is a `SwitchCard`: an icon tile, the title and one short line, the switch at the row's end.
  - While on, its field slides open under the title, past a hairline; off, it slides shut. Never a box inside the card.
  - That field is an inline `TextField`: label and one line on the left, a narrow input at the row's end.
  - Several settings of one form share one panel, a row each (`SwitchCard flush`).
    - A row without a switch keeps the mark, the title and the line, with its control at the end, as a date.
- A read-only value to copy (`CopyValue`) sits in a field as tall as an input, with Copy and Open icons at its end.
- An amount someone checks at a glance (`AmountField`) has large figures and its unit inside the field.

## App shell

The signed-in app (`/app`) uses these patterns. Menu, sheet, action button, segmented control and switch are in `/kit`.

- Desktop: a fixed full-height sidebar on the surface color with a line divider; it stays in view while the page
  scrolls. From top: one row with the logo mark, a slash and the profile switcher (name only, no wallet address);
  page links in named groups for the profile type (the current page on the second surface); the account menu at the
  bottom.
  The collapse button sits at the start of the header. Collapsed, the sidebar is an icon rail with the profile tile on
  top and names as tooltips; the choice is remembered in the browser.
  - A personal profile's money group: Overview, Transactions, My assets, Payments, Requests, Activity and Analytics.
  - It is 16rem wide.
  - Every page link shows without scrolling. A row is 36 px tall, and all rows get lower together in a short window.
    - They fit from 660 px of height, or 770 px with the setup guide open. On touch screens a row stays 44 px tall.
    - In a shorter window only the links scroll, with no scrollbar and a fade at the foot.
- Desktop header: a sticky bar across the content. Breadcrumb of links (profile, page, then the invoice number or the
  form under the page) on the left; on the right a search field with the ⌘K hint, notifications, then Send and
  Receive, every control 40px tall. Content uses the header's side padding, with no maximum width, so its edges line
  up with the header.
  - The bar is the page ground at 88% with a blur, over a hairline.
  - The search field reads "Search or jump to"; the bell's unread dot is the olive mark.
  - In Developer mode a small warning badge, "Test mode" with a flask icon, follows the breadcrumb.
    - Its tooltip says test networks only and that tokens have no value; for owners and Admins it opens Developer mode.
    - Phones show it in the top bar and in the bar of a full-screen form. No strip runs under the header.
    - Beside a page's name in the phone's top bar only the flask shows; its name stays for screen readers.
  - Send is a secondary button with a send icon, only for the profile's owner; Receive is the lime button with a QR
    icon.
- While the profiles load, on a reload or the first open, the shell is the real one, never a separate placeholder.
  - The logo, page links, search, header buttons and tab bar are real.
  - The profile switcher, breadcrumb and account wait as placeholders of their size.
  - Page links and the page follow the profile this browser last opened; with none saved, they wait for the profiles.
  - The page draws its own loading state, so it goes from its placeholders to its content with nothing moving.
  - Its requests wait until the profile is known; then the page starts over with it.
  - Until then the page, search, bell, Send, Receive and More are inert, with no dimming. Page links still open.
- On desktop a page does not repeat the breadcrumb's last step as a visible heading; its h1 is for screen readers
  only, except an invoice with no title, whose number is its heading since nothing else names it. Tablets have no
  breadcrumb, so they show the h1 (and a back link on a record). Phones name the page in the top bar (see
  [Phones](#phones)). Page actions, status filters and search sit in one slim toolbar row at the top.
- ⌘K (or the search field) opens one command dialog: pages, actions, other profiles and recent transactions,
  filtered as you type. Arrow keys move, Enter opens, Escape closes.
  - Pages are the role's sidebar pages, then Settings.
  - Actions: Receive, Send and Transfer as the role allows, then the create pages, New profile and the theme.
  - A business gets New invoice, New payment link and New client; a personal profile gets Request money.
- The bell (R-81) lists the six newest events, each as what happened, then the payment or sender it names.
  - Paid, In your wallet and Held for the payer name the payment (its number, else title) and open its page.
  - Money in that pays nothing reads Received with the sender, and opens it on Transactions.
  - A transfer still confirming says Confirming before its network and time.
  - View all opens Payments for a business and Transactions for a personal profile.
- The account menu holds the email, the app's one theme control (a Dark mode switch item), Settings and Sign out.
  - Settings shows only when the role may open it. Phones reach it from More.
  - On phones the profile sheet also ends with the email, Dark mode and Sign out.
  - Sign out of all devices (R-137) lives in Settings, Security, never in the menu.
- The sidebar's foot, above the account row: the setup guide while steps remain.
  - The setup guide is a small card that starts closed: "Get started" and "n of m done".
  - Its title row opens and closes it with a height transition (none under reduced motion); open, it shows the next
    step with its action and Skip. It has no close button.
  - It goes once every step is done or skipped; phones show it at the top of More.
- Settings (R-255) is one area. From large screens a section column (13rem) sits beside the page.
  - `/app/settings` opens the first section there, Security (`/app/account`).
  - Phones open `/app/settings` as a list of the sections, like a phone's settings app: grouped rows with an icon
    and a chevron. Each section page goes back to that list: from the top bar on phones, a back link on tablets.
  - Billing details is a full-screen form there, and its X goes back to the list.
  - A section's one action, such as Add a passkey or Invite, sits at the phone's foot.
  - No row of tabs scrolls sideways.
  - Your account: Security, Notifications. This profile (its name): Billing details, Accepted assets,
    Developer mode, Team (merchants), Wallet.
  - A section page is its title (large on tablets, in the top bar on phones), then groups (`SettingsGroup`).
    - A group is a small title, one panel of rows, and at most one short note under it.
    - No intro line and no description column.
  - A row (`SETTINGS_ROW`) has its label on the left and its value or control on the right, on phones too.
  - A destructive action, such as Sign out of all devices, is a row in the danger color that confirms first.
  - The page column is at most 48rem wide.
  - Developer mode (R-221): one switch in a panel, like Notifications. A line under it says what On or Off means.
    - A role that can't turn it reads Only the owner or an Admin under it; otherwise there is no note.
    - While it is on, the header (and a phone flow's bar) shows the Test mode badge, which opens this setting.
    - The app then reads every page again in the new mode, without reloading.
    - With no mainnet on, turning it off is refused, and a line says the profile stays in Developer mode.
  - Wallet (R-218, the owner's only): the address with Copy, then Export private key.
    - Phones lead with the address's QR code, then the short address, with Copy address at the foot.
    - Export asks in a dialog with the warning, then opens Privy's export window.
      - With two-step on, it is asked in place of the dialog's buttons; without it, Confirm it's you when stale.
      - Until two-step is set up (wallet MFA on), Set up two-step verification takes the place of Show the key.
    - The warning closes first, so no dialog sits under Privy's.
  - Each section shows only to a role that can open it (D-93). The pages keep their addresses.
  - Security lists the sign-in methods (email, Google), the passkeys, two-step and this device, from its user agent.
    - An email and a Google account with the same address are one row, Email and Google.
    - Under them: Sign out, and Sign out of all devices with its dialog.
  - Passkeys (R-217) have rows of their own, newest first, each with a fingerprint mark and Remove.
    - A row names the password manager, or Passkey, then one line: "Safari on macOS, used Nov 5" ("added" before first use).
    - The one two-step uses has a Two-step badge in Remove's place, which says why it stays.
    - A row is two lines at most: a long name or line is cut, and its title holds the whole.
    - Each Remove is named apart: a passkey with no name adds where it was made.
    - Add a passkey stays under them, for each device the owner signs in on.
    - Remove asks in a small dialog, Keep it or Remove. Adding or removing first confirms it's you, in place.
    - The only way to sign in, and a passkey two-step uses, can't be removed: Remove is off and its tooltip says why.
    - Once a passkey is removed, the focus goes to Add a passkey.
  - Two-step verification (R-219) sits between the sign-in methods and the sessions: one row per method.
    - Passkey (fingerprint mark) and Authenticator app (phone mark), each with a one-line hint.
    - On: an On badge and Remove; removing asks for two-step in place of the dialog's buttons and says what is left.
    - Off: Set up, primary while no method is on; with wallet MFA on, the row says it is needed for sends.
- Two-step setup and two-step itself are a step of the form that needs them, never a dialog over it.
  - Each view is centered: the method's mark in an accent tile, as on the first run's passkey step, a headline and one
    line. Under them, the action full width.
    - Setup ends with a quiet Cancel. A passkey that didn't work adds Create a passkey on this device instead between
      them, as a full-width secondary button.
  - Setup turns on what is missing, the passkey first: "Step 1 of 2", "Step 2 of 2" above the mark.
    - The passkey: "Use your passkey" and a tap on the one on this device; without one, Create a passkey.
    - The app: the QR code, the key in groups of four with Copy and a note to keep it, the code boxes, then Turn on.
    - On a phone, "Open in authenticator app" under the QR code hands the app the key.
    - "One moment" while Privy starts a step: the same buttons as the view that follows, the main one busy.
  - The ask: "Confirm with your passkey" with Continue with passkey, or "Enter your authentication code" with the
    boxes and Verify.
    - With both on, the other method is a full-width secondary button with its mark under the action.
    - The ask has no Cancel: the sheet's Back or Close, or the dialog's Close, ends what asked, and nothing is signed.
    - A wrong code clears and marks the boxes red, with the reason under them, as on the sign-in page.
    - While Privy checks an answer, the other method and the sheet's Back are off: Privy goes on whatever they do.
  - Privy's own MFA windows are off (`noPromptOnMfaRequired`): they would open under Forwend's dialogs.
  - Privy can't list sessions or end one alone ([freezing users](https://docs.privy.io/user-management/users/managing-users/freezing-users.md)), so no session list is shown.
- Confirm it's you (R-137) shows in place of the buttons of the form whose change needs a fresh sign-in.
  - The form stays shown and locked, so the user sees what they confirm; no dialog opens on top of another.
  - An action with no form of its own (Turn off, Signing secret) confirms in its own small dialog, titled with it.
  - It sends a code to the login email at once and says where. The code boxes behave as on the sign-in page.
  - A full code confirms with no click; the same code typed again is tried again.
  - It looks as the two-step views do, centered: the mail mark, "Check your email", then where the code went:
    "Enter the 6-digit code sent to …". The boxes are centered; their label is for screen readers.
  - One status line under them says what is next, and nothing else repeats it:
    - "Sending a code…", then "Didn't get it? Resend in 28s", then a Resend code link once the api's wait is over.
    - "We couldn't send the code. Try again" when the send failed. That is not a wrong code: the boxes stay unmarked.
    - When the hour's codes are used up: "Too many codes for now. Try again in 52 min.", counting down the api's
      Retry-After, then the Resend code link. A code sent a moment ago counts down its real wait too.
  - A full code is checked whatever the send did: an earlier email's code may still be the one.
  - Confirm full width, then a quiet Cancel; a sheet's Back or a dialog's Close gives up as Cancel does.
  - A send's confirm is the sheet's own step, after Send is held (see Send).
  - Cancel gives the form its buttons back, with no error, and the focus returns to the form's action.
  - A wrong or expired code reads "That code is wrong or expired.", and the step stays open.
  - A user with no email login reads that they need one.
  - A request no form claimed asks in a dialog of its own.
- Below large screens the header becomes a top bar with the account initial, a search field and notifications.
  - Phones show a search icon in the field's place, and the bar names the page (see [Phone page titles](#phones)).
- A bottom tab bar has Home, Transactions, My assets and More, as large icons over labels.
  - Tablets put the current tab on the second surface. Phones have no fill or line there: its label turns semibold.
  - More opens a sheet, first with the setup guide while steps remain.
  - Then the profile row (avatar, name, Switch profile and an up/down selector icon) and Settings.
  - Then the remaining sidebar pages of the profile type, in named groups: rows on tablets, tiles on phones.
  - The current page's icon is olive on tablets, and its tile is lime on phones.
  - Current-page links include nested pages; More stays selected for those pages.
  - The bar and page padding include the bottom safe area, and toasts sit above it.
  - A switch opens the new profile's overview (R-76).
- A choice opened from the sidebar is a menu; the same choice on a phone is a bottom sheet (see [Phones](#phones)).
  - `Sheet` becomes a centered panel from small screens up, and fades in like a dialog.
  - All are solid surface panels with the float shadow. Modal backdrops use the `scrim` token, without blur.
  - Menus rise from the edge they open on and close at once.
    - A fade-out would return focus late and shut a menu reopened meanwhile.
  - Reduced motion removes the movement.
  - A sheet's header stays put; its body is the one part that scrolls, so a tall step shows one scrollbar.
- Panels are solid surface with a hairline border, large corners and no shadow; a panel's header row is ruled off.
  Figure strips and tables use hairline rules between cells and rows, not separate cards.
  - A panel (`fw-panel`, `fw-panel-head`) is a card from small screens up, and a plain section on phones (R-251).
- Holdings across tokens (the total balance, the pending parts, On hold) are USD at market prices
  (D-115). An info icon after "USD" says so in a tooltip. Pages name no price provider.
  - A value uses the latest known price, even an old one: stablecoins move little.
  - Without any price for a held token, the total is "—": never 1 USD.
  - While the prices load, the total keeps its placeholder; it never shows the no-prices line meanwhile.
  - Payment flows and history (Received, Sent, money in and out, the charts) value each day's tokens at the same
    latest prices: there is no price history (R-178).
  - A row for one token keeps its symbol.
- Personal overview is rows of cards, like the business overview:
  - Row 1: the balance card beside My assets; then the Balance chart beside Money in and out. The setup guide is in
    the sidebar, never on the overview.
  - Recent transactions spans the width below.
  - Phones stack the balance, Recent transactions, My assets, then Money in and out.
  - The balance card: Total balance, the total (`BigAmount`, cents subtle), its change over the past month.
  - Under them the no-prices line when there is no total, the pending and held links, then the round actions at the card's foot.
  - The mountain art (`BalanceArt`) is a static image per theme, listed in [images](images.md).
  - From small screens it fades in from the right, past the actions, so the total and actions sit on the plain surface.
  - Phones leave it out. The balance line takes its place, between the total and the actions.
    - The line runs with no labels, and its periods sit under it. The Balance chart card is left out there.
    - A finger on the line shows that day's balance in the total's place, and its day in place of the change.
    - With no axis it need not start at zero, so a small change is still visible.
  - Every text keeps at least 4.5:1 contrast, art included.
  - From small screens the card is at least 16rem tall. The total scales with its column (container units).
  - Its placeholders keep the loaded height, so nothing moves when the figures arrive.
  - It keeps its own height: a taller My assets beside it doesn't stretch it.
  - Pending and held money each use one USD summary link to Balances; never list every token in the card.
  - Positive totals below a cent read `<0.01 USD`.
  - Phones set the total at the start, with the change under it as a tinted tag. Moving and held money are rows under the actions.
  - The Balance chart card holds the range control; beside it Money in and out stacks In over Out.
- Business overview (merchant, freelancer, R-63) is three rows of cards (`Card`, unruled headers):
  - Row 1: the Balance card and Pending payments, both at the row's height.
    - Balance: the personal overview's balance (`BalanceHero`) with the business actions.
      - Phones draw it as on the personal overview: the total, the balance line, then the actions.
      - Its pending and held links stay off: Pending payments sits beside it.
    - Then round actions: New invoice (lime), Payment link, Checkout (merchants), Receive, Send (roles that move money).
      - Phones say Invoice and Pay link, and leave Checkout to More, so four tiles fit.
    - Pending payments: the USD total not in the wallet yet, then one row per part, each with its icon.
      - Moving to wallet (paid), Confirming, then Partially paid: surest first.
      - Each row shows its USD amount and opens Payments at its status.
        - Moving to wallet opens `settlementStatus=pending`: exactly the payments it sums.
        - Confirming and Partially paid follow the ledger's bookings, the list each payment's latest state.
        - So they can differ for a while: a partly paid payment with a new on-time deposit lists as Confirming.
      - A part with no money keeps its row, muted, with nothing to open, even without prices.
      - The card never lists single payments.
    - Money on hold is a separate row at the card's foot, linking to My assets: "0.89 USD on hold".
      - Under it: "Extra or late payments. Not part of your balance." No wording says who owes whom.
  - Row 2: the Received card (range control in its header, the range total, Sent, the running-total chart) beside
    My assets (each token's amount, market value and share).
    - On phones the range control sits under the chart, so the transfer count never moves it (R-203).
    - My assets' placeholder is two rows, in a body with its empty state's minimum height.
  - Row 3: Latest payments beside Unpaid; each sizes to its rows instead of matching the other's height.
  - Latest payments: six rows from the Payments list's first page, with a source icon (the payment always comes in).
    - A row is the payment and its day, then the customer under it; the source is the icon.
  - Phones put Latest payments right under the balance, then the other cards in that order.
  - Filters, search and CSV export live on Transactions.
  - A range with nothing received draws a flat line at zero, as a real zero should.
  - A failed or missing history keeps the chart's frame and dates, faded, under a centered error or note.
- My assets' rows each carry their share in percent ("<1%" for a sliver).
- Unpaid (R-95, D-114) is a card on the overview's last row. It lists only what customers still owe.
  - The title and, when something is left, the USD total at its right.
  - Rows: the client (or title, or number), then the number and "12 days late" (warning color) or "Partially paid".
  - The amount sits on the right with "left to pay" under it. A checkout row opens its payment, an invoice row its invoice.
  - Money on hold shows as Overpaid on its payment and as On hold in My assets, never here.
  - Five rows, then Show all n, which moves focus to the first row it adds.
  - Nothing unpaid is a compact empty state: "Nothing unpaid right now."
- Charts are drawn by us, with no grid lines and no value axis: the readout gives each exact amount and the dates
  (first, middle, last; first and last on phones) sit under the plot. A phone's balance line has neither. The balance is one smooth ink line (monotone, so
  it never overshoots a real value or dips under zero) over a wash that fades down, from zero with a little headroom;
  it draws itself in. Today's point is an olive (`accent`) dot with a soft ring that leaves it now and then (it is live).
  While a point is chosen, the line up to it stays ink and the rest steps back, a dotted vertical cursor drops from
  the point, and the readout floats just above it. Received is the same line over the running total received in the
  range, so it only climbs and its end is the range's Received figure; the readout adds what came in that day.
  Pointer, tap or arrow keys choose a point; only keyboard moves are announced, and a hidden table gives screen
  readers every value. Range choice is a segmented control. Reduced motion shows every chart in place. A failed figure shows "—" with Try again,
  never an endless skeleton.
- Analytics (R-266) follows Activity in the page links, for everyone who can read payments.
  - One row leads: the View menu on the left and the period (1W, 1M, 3M, 1Y) on the right.
    - On phones the row is "Volume" and the View menu, and the period sits under the chart.
    - View is a tree: All profiles, each profile, and the open profile's stores set in under it.
    - It shows only with more than one choice. The place and the period stay in the URL.
    - Rows of Profiles and Stores lead down; View and Back lead up. The period stays on the way.
  - The Volume card leads with one large figure and its change from the period before.
    - Each day, week or month is an ink bar in front of a wider quiet bar: the same one of the period before.
    - A legend names both. The readout gives the volume, the payment count and the volume before.
    - Payments, Average payment and Paid rate follow in a quiet strip.
    - Phones have no card: the figure, its change, the bars and the period, then rows.
      - The rows are the strip's three figures and Busiest time.
  - Then cards split the volume: Profiles or Stores, Ways to get paid, Tokens and networks, Top payment links.
    - Profiles, stores and links are ranked rows: the name, volume, payment count and percent, largest first.
      - Each has a tag with its change from the period before. Past 5 rows, Show all opens the rest.
    - Ways to get paid is a thick donut beside its legend. Each way keeps its own color (`chart-1` to `chart-5`).
      - The middle counts the payments; a slice or legend row under the pointer shows its percent there.
    - Tokens and networks are columns that fill from the foot, each over its token icon. More than fit scroll sideways.
    - A lone last card takes the full width. Under 256 px of row, the row's icon goes, so its name has room.
    - Phones show one list at a time in place of the cards, with a control to switch (`PhoneBreakdown`).
      - A row has the name and payment count, then the volume and percent. Empty lists are left out.
  - From small screens, When customers pay is a grid: seven weekdays by twelve two-hour squares, darker with more payments.
    - It is in the viewer's own time zone. The line above names the busiest time, or the square chosen.
    - Pointer, tap or arrow keys choose a square; only keyboard moves are announced. A hidden list gives screen readers every one.
  - A new period or place keeps the old figures, dimmed, until the new ones come. The first load has placeholders of the same shape.
  - No payments is one empty state in place of the cards. A token without a price shows "—" with the reason.
- My assets: Total balance (`BalanceFigure`), then one row per held token. Phones lead with the overview's balance block.
  - Tokens with nothing in them wait behind Show n empty tokens. Past 10 tokens a Search tokens field leads the list.
  - Below large screens, Receive (lime) and Send sit under the total, as the header's buttons are hidden there.
  - So a business reaches Send on a phone from the My assets tab.
  - Wide screens: columns Asset, In wallet, Moving to wallet, Not final, On hold.
  - The in-wallet amount carries its token ("12,400.10 USDC"), with its market value under it.
  - Moving to wallet is paid money being transferred; Not final is confirming or partly paid money, which may still
    turn out to be the payer's. Each header's title says so.
  - Nothing in a column is a quiet dash on wide screens.
  - Phones: each token is one row, as in a wallet app: its mark and network, then the amount and its value on the
    right.
    - A token with money moving, not final or on hold has a chevron: a tap opens one labelled line per kind.
  - The placeholder is two rows of that shape, under the column titles on wide screens.
- Invoices and Activity: the shared status filter (below) and a search; an Invoices row opens its
  invoice. An Activity row is a past-tense event ("Invoice created", "Payment received", "Held for the customer");
  its status column is headed Status: where the payment stands now, not what the event did. Activity and Transactions page through the API's cursor, so their history reaches its start.
  Transactions has a direction filter (All, In, Out) and a search. The API filters and searches the whole list, and the
  URL keeps both. A confirmed transfer shows its status as a green dot and plain text; only one still confirming gets
  a pill. Transactions phone rows always name the status: a green dot and Confirmed, or a turning icon and the pending state. A filter or search with no rows says nothing matched, with a button to clear them. A transaction hash links to the chain's block explorer in a new tab (Transactions, Activity,
  invoice detail, pay page).
- Record lists (Payments, Invoices, Payment links, Stores, Clients, Jobs) use one `DataTable` (`shared/components`).
  - Plain header labels in the small size over a hairline; rows 44px tall and one line, hairlines between rows, a tint
    on hover; the whole row opens the record.
  - Columns show by the panel's own width (container queries), not the screen's, so a collapsed sidebar shows more.
    A column that drops has its fact in the phone row or on the record's page.
  - Headers are one or two short words, with no caption after them.
  - An end column (an amount) is never cut: it takes its content's width, and the text columns give way.
  - Narrower than 48rem the rows become two short lines, each with a part at its end.
    - First what it is and the amount, then the details and the status.
    - Only the title and details are cut. A time that leaves the title under 5.5rem goes whole, so the name stays readable.
  - A table never breaks into day bands: the date is a column.
    - Activity and Payments write it "Today, 2:14 PM", as Transactions does.
    - Their phone rows, and those of Invoices, sit under day headings, with the time after the title.
  - Loading shows `DataTableSkeleton` with the table's own columns where the list passes them (Activity, Payments,
    Invoices); Transactions draws its own, the same way.
    - The real headers stay, and each cell has its shape: a round icon and a bar, a pill, or an end bar.
    - Phone rows have the real rows' two lines and icon, with the day heading where the list has one.
  - A failed read is one `LoadError` with Try again; an empty list says what fills it and offers its next step.
  - A filter with no rows names the list ("No payments match") and what narrowed it ("Search “mara”, status
    Closed unpaid."), with a button to clear it.
- Every list of records draws one row, on every screen size (`RowTile`, `RowName`).
  - An icon of its kind leads it, with the network's logo on the corner when it has one. Clients show their initials.
  - Its phone row: the name, its time or date, the amount with a small unit; then one detail and the status's icon and words.
    - A row leaves out what its record has not: a store has no amount, and a payment link no date.
- One status filter on every payment list (Payments, Invoices, Activity): `paymentStateGroup`, shown by `ListFilters`.
  - All, then the D-114 states: Waiting for payment, Confirming, Partially paid, Paid, Overpaid, Closed unpaid, Canceled.
  - Each option has its status pill's label and icon. In wallet is a wallet state, so it is a column, not a status.
  - The URL keeps it as `state`, the same parameter on all three APIs.
  - The Source filter's options carry the source icons the tables show.
- A period is one `DateRangePicker` field, never a From and a To:
  - The trigger reads "Oct 1 – Oct 31, 2026"; empty, "Any time"; Clear sits at its end.
  - Its popover: presets (Last 7 days, Last 30 days, This month, Last month, This year) beside two months.
  - Phones open it as a sheet, with the presets as chips over one month.
  - The first press starts the period and the second ends it, the days between shaded; a press before the start
    starts again. The time zone is one quiet line in the popover's foot, not in the label.
  - Date popovers are placed by the viewport, so a scrolling dialog never clips them.
- Empty and failed states, everywhere:
  - They sit where the content would, centered on both axes: an icon tile, a one-line title, then the action.
  - A card or panel keeps its loaded size: its body has one minimum height for every state.
  - A card's placeholders take the loaded parts' places: the figure's line box, the change line, the rows.
    - `LineSkeleton` takes the line's text size, so its height follows the text. Known words, such as titles, show at once.
    - A part that few records have gets no placeholder.
  - A record page's header placeholder (`DetailHeaderSkeleton`) keeps the header's parts in place, so the panels stay put.
    - Its back link already works; the title, line, figure and actions are placeholders.
    - `badge` keeps a place for the status where every record shows one.
  - Below it, each panel keeps its title, rows and list placeholders: the link, store, client and job pages.
  - Error and empty share one shape: `LoadError` (danger tile, Try again) and `EmptyState compact` (grey tile).
  - When the state is the page's whole content (a list with nothing yet, nothing matching, or a failed read), it has
    no frame and fills the workspace under the toolbar (`page`), so no shallow box sits above empty space.
    - It is marked `data-page-empty`: the app's main column then takes the screen's height under the header, and every
      box down to the state grows, so it stands in the middle of what is left on screen.
    - A list with nothing yet hides its toolbar (search, filters, New, Export): the state's own action is the only one,
      and it centers on the whole workspace. Nothing matching keeps the toolbar, so the filter can be cleared.
  - A record page that can't show its record is `RecordMissing`, a `page` state on the record's page and its edit page (R-269).
    - Another of the person's profiles holds it: the title names that profile, and one button switches there.
      - When that profile is also in the other mode, the same button says that it changes Developer mode too.
      - A role that can't change the mode reads who can, with a button back to the list.
    - It takes the page's place also when the open profile's role can't open that section.
    - The open profile holds it in its other mode: the title says test or live, and one button changes Developer mode.
    - Else it says the record isn't here, with a button back to the list.
    - While it looks for the record, the space stays empty, so nothing jumps.
  - Only when the last data still shows does a failed refresh become a one-line notice above it (`LoadError inline`).
  - When the server can't be reached, one `ServerStrip` sits under the app's header instead (R-210).
    - Each part's own refresh notice steps back meanwhile, so the same news never shows twice.
    - It retries every read on the refresh's beat and goes once the server answers.
  - A new filter or search keeps the last rows in place, dimmed and busy, until its own answer arrives.
  - Show more sits in the table's footer. A list stays live (polled) only while it shows its first page.
- Transactions table: a ruled table from 48rem of the list's own width, one line per transfer in 44px rows, with a
  Date column (Today or Yesterday, else the short date with the year only for another year, then the time, then the
  explorer link). The network has its own column from 64rem; narrower, its logo sits on the direction icon's corner.
  - A Fee column sits before Amount. The amount never includes the fee: money in shows what arrived, money out what
    the other side got.
  - The fee is cut to 4 decimals under 1 and 2 from 1 up, never rounded up; its title carries the exact fee.
  - It says No fee where Forwend paid it, and shows a dash where none was recorded.
  - While rows load, the real headers stay and each cell has its own placeholder shape.
  - Long amounts are never cut; the Transaction column gives way.
  - No match says "No transactions match" with what was searched and the direction, then Clear filter and search.
  - The empty page offers Receive.
- Transactions on phones: rows sit under quiet day headings (Today, Yesterday, then the weekday and date).
  - Each row is two lines: what it was and the amount, then the status and time. The fee is left to the opened row.
  - The title names the invoice and client it paid, else "From", "To", "Payment from" or "Own transfer to" and the address.
  - The network is its logo on the direction icon's corner, and in words for screen readers.
  - The type ends the second line: Income, Invoice payment, Sent and so on.
  - A tap opens a sheet, centered at its top: the token's logo, the amount and the network.
    - Then a sum of the amount and its fee to the last digit.
    - Then status, date, the other side's address, the transaction link, the records value and the type.
- Transactions' Type column (R-109) follows the Transaction column; on phones the type is in the row and in the opened row.
  - An invoice payment is an underlined link: the invoice number, then the client after a middle dot.
  - Income, Own transfer and Sent are quiet text.
  - The app sets the type, so no screen asks for one.
  - A signed send no block holds yet is the first row, with the Sending status, until its transfer's row replaces it.
  - The overview's Recent transactions keeps its columns, with no type.
- Export opens a dialog: the file, an optional period, the Records currency select, then one button.
  - The file is a segmented control: All transactions (CSV) or Income statement (PDF, R-113).
  - The button names the format: Download CSV or Download PDF. The dialog's close is the only way out beside it.
  - The period is one `DateRangePicker` (see the period rule above); its foot says "Days are in UTC."
  - The statement needs both days: the empty field says "Choose days", and a missing day is the field's own error.
  - The Records currency select (R-111) saves the profile's other currency as soon as it is chosen.
  - It lives here because the export adds its columns, and a phone's toolbar has no room for a second control.
  - Its hint says the transactions also show amounts in it.
  - A failed save or read shows under it as the field's error.
  - Without billing details the error line says why and ends with an Add billing details link.
  - That link opens billing details with a way back: saving them returns to Transactions.
  - Days with more transactions than one file holds (R-118) say to choose a shorter period.
- With a records currency, each amount has a quiet second line: the value as money in that currency.
  - The line is a small dotted-underline button; its tooltip, opened by hover, focus or tap, gives the ECB rate's day.
  - A value that rounds to 0 reads as less than the currency's smallest unit, such as `<€0.01`.
- Record pages (payment, invoice, client, store, job, link) open with `DetailHeader`, with an icon tile before the
  title:
  - A client's tile holds its initials, as its avatar in the list; a store's holds the store icon.
  - Payments and invoices add their amount as the figure beside the actions.
  - Tablets add a 44px back link; phones go back from the top bar.
  - The title with its badges, one quiet meta line, the figure and the actions at the row's end.
  - Phones have no icon tile. The name and status share one row, then the facts, the figure and the actions as tiles.
  - A payment and an invoice draw a centered top of their own on phones, and the title is for screen readers.
  - The payment page has no next-step sentence: its badges, Amount figures and any notice say the state.
  - The body is a main column with a Details panel on the side; phones stack it.
  - Link, client and store pages give the side 22rem and keep it in view while the main column scrolls.
  - Their list's own actions (Open in Invoices or Payments, Export) sit at the list's head, not in the header.
- Checkout (`/app/checkout`, merchants with invoices.write) takes a payment in person:
  - From large screens the sale is a 26rem column, with Recent checkouts beside it; phones stack them.
  - Recent checkouts is the payments list of checkouts, newest first, under its heading with View all.
  - The sale is one card (`SaleCard`) with no heading: a bar, the customer's part in the middle, actions at the foot.
    - It keeps one size from the amount to Paid, so a step never moves the page.
    - Each new step fades in place from a slight blur; nothing slides. Reduced motion shows it at once.
    - Until the stores load, it holds placeholders of the amount, the keys and the button.
  - On a phone the sale is the whole first screen (`data-phone-flow`): the app's header and tab bar step aside.
    - The foot sits at the screen's bottom, within thumb reach. Recent checkouts follows below the screen.
  - The amount is the screen: "Amount to charge", the figure at 64px (`AmountField bare`), then a keypad.
    - The bar holds Back to the overview (phones), Store when there is more than one, and Recent (phones).
    - The keys are 56px tiles; they never open the phone's keyboard, so Show QR code stays in view.
    - A keyboard still types into the amount.
    - Add a reference or note opens a sheet with Order reference and What it's for, then Done.
    - Once one is set, a chip takes the button's place and opens the sheet again.
      - With both set it shows both: "order-42, Blue jacket".
      - Each is cut on its own, so a long reference never hides the note.
    - Show QR code (lime, 56px) sits at the foot; a failed start shows its notice above the keys.
  - Without billing details it shows the same empty state as New invoice, which comes back here.
  - The sale's bar: Cancel sale at its start while nothing is paid, its name, Test mode and More actions at its end.
    - With a reference and a note, the note is a second line under the reference.
  - Waiting: the store, the amount in USD at one size, cents included, then one 300px QR code of the pay link.
    - At the foot a line says the customer is to pay, or part is paid, with the close time under it.
    - Then Copy payment link.
  - Once money is seen, the QR code and Copy payment link go, so the customer can't pay twice.
    - Instead: a ring, Payment seen, the amount, the token and network, and its confirming count.
    - At the foot: "Do not hand over the order yet. Wait for Paid."
    - The code returns only while part is still owed and nothing is on its way.
  - Paid turns the card green: a check in a green circle, Paid, the amount and "You can hand over the order."
    - At the foot New sale (lime), then Open payment.
  - Closed or canceled: a clock, Checkout closed, its status and the amount in a quiet color; then New sale.
  - It checks every 3 seconds until decided.
  - More actions holds Open payment; Cancel sale opens the same confirm as Cancel checkout.
  - Once canceled, or too late because money arrived, the dialog closes with a toast and focus moves to the title.
  - A checkout's payment page has the same Cancel checkout in its More actions.
  - A retried tap reuses the idempotency key; any change makes a new one.
- Clients (R-86) is laid out like Invoices: the toolbar's search (name, email, tax ID) with Add client at its end
  (in the top bar on phones), then a table of the client with its initials avatar, billing email, country and tax
  ID, where a row opens the client (a long country gives way to the name on phones).
  - A client's page is a record page: New invoice (lime, `?client=<id>` fills the client), Edit and More actions.
    Its main column lists invoices that mention the client; Details sit on the side.
  - The form asks "Who is this client?": a person (full name, no tax ID) or a business (legal name, tax ID).
  - New client and Edit client are step forms under Clients (see the step form layout).
    - Steps: Contact, Address and tax (Address for a person), then On invoices.
    - On invoices holds the default PO or reference and the payment reminders default (R-97).
  - Delete sits in the client page's More actions and asks to confirm in a dialog, as Cancel does on an invoice.
- Stores (R-134) sits in a merchant's Get paid group after Clients. It is laid out like Clients, without search.
  A store's page is a record page (project ID with Copy, Edit for stores.write) with its payments:
  - Add store sits at the right above the table (in the top bar on phones). No intro line.
  - The table shows the store, its project ID, when its checkout closes and its allowed origins.
    - The phone row shows only when checkouts close; the origins are on the store's page.
  - New store and Edit store are step forms, as New client is (see the step form layout).
  - The store's page shows the project ID with a Copy button; the form does not. A store has no delete.
    - Phones show the ID short, and a tap shows it whole. Payments leads the page's tiles.
  - The Accepted assets step (R-136) uses the accepted-assets selector over the tokens the profile has on; one must
    stay chosen.
  - The Brand step holds the logo and the accent color (R-135).
  - The logo shows in a bordered box with Upload or Replace logo, and Remove logo; on Edit a chosen file uploads at once.
  - On New store a chosen logo uploads when the store is saved.
  - Accent color is a text field for `#rrggbb` with the browser's color picker as its action.
  - New invoice shows a Store select in Details when the profile has two or more stores.
  - Picking a store sets the close to its default, unless a due date or the owner set one.
  - The return link's hint names the store's origins. The invoice list adds the store after the title.
- Payments (R-166, R-177) is the merchant's list of every customer payment: invoices, checkouts and link purchases.
  - All payments, Issues and Balance report use the segmented control; Export sits at the row's end.
  - One toolbar row: the search (order, invoice, customer or amount), then Status, Source and, with two or more
    stores, Store as select menus. Every filter stays in the URL.
  - Status also offers Moving to wallet, after Paid: paid payments whose money is not in the wallet yet.
    - Its URL is `settlementStatus=pending`. It replaces the payment status, so the menu shows one choice.
    - The Balance report has no Status menu, so this filter never narrows it.
  - Columns: Payment, Customer, Store, Date, Status, Wallet, Amount.
    - Payment is the order reference, else the invoice number, else the title.
    - Its round icon is the source (invoice, checkout, request, payment link), with the network's logo on its corner.
    - Amount says what arrived of what was asked ("0.50 of 1.23 USDC") only when the two differ.
    - Issues shows the issue in place of Wallet and Date: a warning dot, the problem in ink with its full text as
      the title, and "+n" for more.
    - Store shows only on the widest tables; the phone row and the payment page still name the store or source.
    - Testnet is a neutral badge on each row, so it never outshouts a status that needs action.
      The phone row says it as plain text, first on the second line, where it is never cut.
    - A payment the customer sent from another chain shows NEAR's mark and name in a quiet outline (R-239).
      The phone row says it too; the overview's latest payments say "via NEAR Intents". A deposit 1Click returned
      gets none.
  - A profile with no payments shows only the empty state, with New invoice and New payment link (New request on a
    personal profile).
  - The payment status and the wallet transfer are separate (D-114): a status badge, then quiet wallet text
    (Pending, In wallet, Delayed, Needs review, or a dash before anything is due).
  - Unpaid attempts stay visible; requested amounts never imply received or settled money.
  - Payment details use `DetailHeader` with the source's icon tile and the status and wallet badges by the title.
    - The header has no figure: the sum under it is the figure.
    - Open checkout or Open receipt and Export (both 40px) sit beside the header from large screens.
    - Below large screens they sit under the sum, each as wide as the others: Receipt or Checkout, Invoice, Export.
    - Phones show them as tiles under the figure, before the sum's other lines.
    - Invoice opens the invoice PDF and shows only there; Details keeps the same link. Each button leads with its icon.
    - They are one element after the sum in the page, placed beside the header by the page's grid from large screens.
  - A notice under the header names each problem no other part shows, once (R-192).
    - Payment records to review, an unexpected transfer, a webhook that fails.
    - On the Payments list, phones show failing webhooks as one outlined row that opens Developers.
    - The wallet transfer and what is still due are never repeated.
  - Under the header, the money is one sum (R-248): Customer paid, each amount taken from it, In your wallet.
    - The figures taken are Refunded, Held for the customer, Network fee and Platform fee, each only above 0.
    - The last figure is In your wallet once settled, with a success check, else Expected in your wallet.
    - Paid, with a transfer not refused or waiting, the narrow headline reads "On its way to your wallet" with a
      spinner and "Expected once Base confirms it". Anything else not settled keeps Expected in your wallet.
    - From large screens the figures sit in a row; the last one is larger, on the tinted surface.
    - A round sign sits on each divider: minus before each amount taken, equals before the last figure.
    - The signs show only when the first figure less the others equals the last. A part payment shows Still due and no signs.
    - Customer paid adds "of 1.23 USDC requested" when the money that came differs from the request.
    - The sum shows only the figures; token, chain, origin conversion and transfer times live in How the money moved.
    - The sum is a bordered card with the large radius from small screens up.
    - Below large screens the last figure is the headline, and the others are lines under it with a minus sign.
    - On phones the page's top is centered with no card: the token's logo, the headline, the status, the payment and its time.
      - Once settled the headline reads In your wallet, so the status shows only while money is held.
    - Before money the first figure is Requested.
    - Until a token is locked, a last cell reads Accepts: an `AssetStack` and "4 options, the customer picks".
      - Phones leave this cell out.
    - The owner sees no fee or wallet figure on a payment canceled or closed unpaid.
  - How the money moved (R-248) is one list for every movement.
    - A row has a node on one connecting line, a title, where and when under it, the amount, and the explorer link.
    - A row made the day the payment was shows its time alone; another day adds the date (`timeNear`).
    - Order: Created, deposits by time, fees, the wallet transfer or Checkout closed, then returns by time.
    - The amount sits beside the text while both fit; a long one moves under it and may break.
    - Money rows show the token's logo with its network: Customer sent, To your wallet or In your wallet (a filled
      wallet disc), Returned to the payer (a quiet disc, the amount with a minus sign).
    - Notes between them are smaller and muted: Created, Network fee with its amount, Checkout closed.
    - The explorer link shows the short hash from small screens and the icon alone on phones.
    - The deposit that paid the payment carries the Paid badge. A booked deposit shows no other state.
    - A deposit still confirming shows a soft box with a spinner, "Confirming (n/m)" and the time left in an info
      tooltip, or "being verified".
    - A late deposit shows a neutral Held for the customer badge.
    - A wallet transfer not yet settled shows one badge: Preparing, Confirming, Delayed, Daily limit reached,
      Check the transaction or Needs review.
    - What has not happened yet is in subtle text with an outlined node: Waiting for the payment, To your wallet.
    - A payment whose status is expired or canceled ends with Checkout closed, also before the API's closed flag.
    - The first row not done is the current step (`aria-current="step"`); a fee line never is.
  - A payment through NEAR Intents (R-239) adds two rows before the Base deposit.
    - Customer sent: the customer's token and chain logos, the amount and its transaction.
    - Returned to the customer, a quiet line under it, when 1Click sent part of it back.
    - Converted by NEAR Intents, or Converting through NEAR Intents until 1Click delivered or its money paid the payment.
    - NEAR Intents is NEAR's mark and the words, never a wordmark image.
    - The Base deposit 1Click delivered reads "Converted to USDC"; any other deposit reads Customer sent.
    - A returned deposit leaves a direct payment's rows.
    - Money booked first on another option keeps the customer's rows.
    - Once 1Click delivered, "USDC arrives on Base" follows with its Base transaction until the scan books the deposit.
  - Held money is the customer's, not the owner's problem: no notice, no warning color (D-118).
    - Hovering or tapping the status badge shows one sentence per held amount: how much, why, and who handles any return.
    - Example: "0.50 USDC over the amount is held for the customer, and Forwend support handles any return."
    - The owner has no return button.
  - The body is two columns from extra-large screens: three fifths for the main column, two fifths (at least 24rem) beside it.
    - Main: How the money moved, then the items. Side: Details (reference, what it's for, invoice, link, store, customer,
      checkout close, metadata, PDFs).
    - Held is the ledger's held money once booked, so it is gone after the return.
  - While it loads, placeholders keep the page's shape: the header, the sum's three cells, four rows, the details.
    The loaded body fades in once (`fw-fade-in`, base duration); reduced motion shows it at once.
  - No ledger table or contract panel: a webhook that fails shows as a notice whose action opens Developers.
  - Issues names held money with its reason; the cell's title is the status badge's sentence.
  - A list's Received amount over the request keeps the ink color; its title says the extra is held for the customer.
  - Beside the money (two fifths of the width from extra-large screens) a Details panel links the order reference, the
    invoice, the payment link and the store, then the customer, the token, the checkout close, metadata and the PDFs.
  - Open checkout or Open receipt opens the pay page in a new tab, marked as the owner's preview.
  - Desktop rows stay on one line; phone rows show the same payment and wallet states in a compact stack.
  - The used token and network appear first; transaction links stay beside received amounts.
  - Payment detail uses "Confirming (9/599)" for each pending deposit; an info icon opens the estimated time remaining.
  - Settlement transaction links remain visible while pending and after completion.
  - Finality estimates use observed receipt blocks and chain time; missing evidence never produces a countdown.
  - Normal confirmation waits never repeat as payment problems. Actual failures keep their required action.
  - A missing total shows "Confirming"; its info tooltip keeps remaining blocks and estimated time when available.
  - Normal detail polling requests only used options and options with money or actionable errors.
  - Test payments have a small Testnet label in lists, details and the public checkout header.
  - Payment identity, amounts and status stay apart from investigation details.
  - Each token and network keeps its own receive balance, merchant payable, payer-held funds and observed returns.
  - The Payments CSV has one row per movement: network, token contract and the signed receiver, payable and held changes.
    - An allocation row never implies another token transfer.
  - Unused pending history creates no merchant warning. Conflicting evidence shows a short explanation and the required action.
  - Transactions lists every transfer of the wallet, across all stores.
  - Balance report says where the merchant's money went, in the words a merchant uses. Periods are recorded UTC days.
    - It covers every payment, except under a link filter, which the view names.
    - The period and Export sit at the end of the tabs' row. Where they don't fit, they take both ends of the row below.
    - Export on this view uses the same filters and starts with the same period.
      - The search and filters of the other views reach neither.
    - It opens with one sum: received, less fees, returns, not sent yet and held, is what was sent to the wallet.
      - Money at the start of the period comes first when there is any. Other parts at zero are left out.
      - From 1280 px the parts are cells side by side, with their signs on the lines between, as on a payment's page.
      - Narrower, or with more than five parts, what was sent leads and the parts are rows under it.
      - On a phone the lead is centered and has no card around it.
    - With one token that moved money, the sum is in that token and no table shows.
      - Every figure has the same number of decimals, enough for the exact amounts, so the sum adds up on screen.
    - With two or more the sum is in USD, each stablecoin at $1. The table below has one row per token and store.
      - Figures are cut to cents. Those that lost most get a cent back until the sum adds up.
      - The columns are the sum's parts, without a unit. Not sent yet and Held show only when some row has them.
      - Status shows only when some row is not Up to date, and Store only when the report has two or more.
      - A tablet row keeps Received and Sent, a phone row Sent. A row's details are its own sum.
    - A green check beside the last figure says nothing is open. Words show only for what is in the way.
      - A network whose scan is behind reads "Base is delayed". An unexpected transfer links to Issues.
      - What is still open on a token is said in sentences. Block numbers and checks at zero never show.
    - From six rows on, a search and a status control sit above the table. Rows show 20 at a time.
    - Tokens with no money moved and nothing open never show.
      - A delay on such a token's network is still said, because unread money may be there.
    - While it loads, the sum shows three parts and the table four rows of placeholders.
    - Another period dims the report until it arrives.
    - The period is one `DateRangePicker`, as on both exports (Payments, Transactions).
  - Export uses the list's filters and the same period field as Transactions; invalid or unresolved filters disable it.
    - Its dialog has the period and Download CSV. With a filter or search on, one line says the file holds only those payments.
  - Invoices name a customer by name or email; business tax fields are optional, and personal requests keep a shorter form.
  - Failed store, billing or token loads show explicit retry actions; empty acceptance never restores disabled tokens.
- Payment links (R-140) sits after Invoices in the Get paid group of a merchant or freelancer.
  - It is laid out like Stores: New link above the table at its right (for roles that can make links).
  - The table shows the link with its `/l/<slug>`, the amount, a status badge and visits, paid purchases and, when there are any, those in progress.
  - The status is On, Off, Ended, Limit reached or Setup needed; only On is green.
  - Test links keep their mode label in lists and details; public checkout shows Testnet beside the payee.
  - The link page reads one link (`GET /links/{id}`) and opens with `DetailHeader`: a link icon tile, the title with
    status and mode badges, "Payment link" and "Created …", the price as the figure and More actions.
    - An open price reads "Any amount", its range, or its one limit under the label Minimum or Maximum.
  - More actions holds Edit payment link and Turn off or Turn on, which saves at once with a toast.
  - Main column: Visits, Paid (with its share of visits) and, when there are any, In progress, then the purchases.
  - Side column (first on narrower screens): Share, with the QR code centered over the address in a
    `CopyValue` (Open in a new tab, Copy); then Details with the store, last day, payment limit and last update.
  - On phones Copy link and Open are the page's first tiles, and the purchases come last.
  - Open in Payments shows the same purchases on the Payments page with search and filters.
  - New and Edit use the step form layout; `/app/links/<id>/edit` edits the offer, and `/app/links/<id>` stays its page.
  - A new link may have an address of the owner's choice: a field that starts with the site's `/l/`, empty for a random one.
    - Capitals are lowered, and a whole link pasted in keeps only its end. A taken or reserved address is the field's error.
    - Edit shows the address with Copy, because it never changes.
  - Amount is a segmented control: A fixed amount, or The payer enters it.
    - The price is an `AmountField` with USD inside; the payer's range is an optional minimum and maximum side by side.
  - Limits is one panel: Reusable with its payment limit, Last day with its date, and The link is on.
  - A new link opens on its page after saving, where the address shows with a Copy button.
  - Editing keeps the store selector disabled; failed store loading blocks the form with a retry action.
- Settings opens from the account menu, and on phones from More (see App shell); its sections share one frame.
  - Developers is a sidebar page, not a Settings section, so its tables keep the full content width.
- Accepted assets (R-136) uses the accepted-assets selector: one row per asset, its networks under it.
  - Under it, a `SwitchCard` "Accept other tokens" (R-240), on by default; its line says payers of live invoices can use
    a token on another chain and the owner gets USDC on Base.
    - It follows the box rules below and saves only the switch.
  - A change saves at once and confirms with a toast, Changes saved; a refused save says so in a line under it.
    - Another change while it shows replaces it, so quick changes never stack toasts.
  - A box changes the moment it is pressed, and every box stays usable while it saves. A refused save puts it back.
  - The last token on can't be turned off; a quiet line under it says one stays on.
  - New invoice offers only the tokens on for the profile and the picked store.
- Developers (R-145) is in the sidebar's Build group for a freelancer's or merchant's owner and Admins.
  - A Read the API docs link to `/docs` sits under the title.
  - The profile ID follows, with Copy: the API's routes name it. API keys is a panel with a table, New key (lime) in its head.
    - On phones New key sits at the page's foot.
  - Columns: Name, Key (`fw_live_…` or `fw_test_…` and the last 4), Store (merchants), Access, Last used.
  - The list is the profile's mode; in Developer mode Test mode shows once, on the panel.
  - New key is a dialog: Name, a Store select when there are two or more, and scope checkboxes.
  - After it saves, a dialog shows the key's text once, with Copy focused and Done.
  - A key's More actions menu holds Roll, with an overlap select, and Revoke, which confirms.
  - Roll ends on the new key's text, shown once; a rolled key shows when it stops and offers only Revoke.
  - Webhooks (R-149) follows for owners and Admins: a panel whose head holds the intro and New endpoint (secondary).
  - Columns: Endpoint (the description over the host and path), Store, Events, Status (On or Off), Last delivery.
  - With no description, the host and path lead the row, once.
  - The row never shows the URL's query, which may hold the receiver's token.
  - New endpoint is a dialog: URL, Description, a Store select for a merchant, event checkboxes and a Send events switch.
  - An endpoint's More actions menu holds Deliveries, Edit, Turn on or off, Signing secret, Rotate secret and Delete.
  - Signing secret shows the secrets with Copy, the old one with when it stops. Rotate and Delete confirm first.
  - Deliveries is a sheet: Send test event, a window select with Resend failed, then the newest deliveries.
  - While open, the sheet asks for the deliveries again every 15 seconds, so a test event turns Delivered.
  - A delivery row: the event and its invoice number, when, a status badge, Resend, and its attempts in a disclosure.
  - Results and errors in the sheet show in its status line, not as toasts.
- AI agents (R-261) is in the Build group, after Developers, for a freelancer's or merchant's invoice readers.
  - Under the title, one line says what it does, with a link to the Charge AI agents guide.
  - Agents pay with leads: a strip of pills, one per network, each the token's logo with its chain's, the symbol and
    the network.
    - Test mode shows beside the label. Paid to follows, on the right from 640 px: the profile's name.
    - The name's tooltip shows the profile's full wallet.
    - No network is a line that links Accepted assets. While agent payments are unavailable, a load error offers Try
      again.
  - Before any agent paid, Set up a route comes next; once one has, the summary and Agent payments do, and setup
    follows them.
  - The summary is a panel of three figures, as on a payment link: Today, 7 days and 30 days.
    - Each is USD at market prices, `<0.01` below a cent, over its payment count. Days are UTC.
    - On phones the summary leads the page: Today is large, and 7 and 30 days are rows under it.
  - Top routes follows when there are any: the 5 routes paid most in 30 days, each with its USD and payment count.
  - Set up a route is three numbered steps.
    - First, an API key: Make an API key opens Developers. Without the keys permission, it says to ask an owner or admin.
    - Then the `.env` lines with the profile's ID and key mode, then `paid()` in Express, Next.js and Hono tabs.
  - Until the payments load, one placeholder holds the place of both panels, so neither jumps.
  - Agent payments: a compact table, newest first, with Show more.
    - Columns: Paid for (the route's description over its address), Amount with the token's logo, Network with the
      chain's logo, Agent wallet (short, full in a tooltip, also on phones), Date.
    - The last cell is the explorer link, or a Settling badge.
    - On phones the facts sit under Paid for, and the amount leads the row's end.
- Team (R-139) is a Settings section for a merchant profile's owner and members.
  - It is laid out like the other sections: a title, then panels. No open invites is one quiet line.
  - An Admin sees Members, then Open invites, each a panel with a compact table.
    - Members: Member, Stores, Role. Open invites: Email, Stores, Expires, Role.
  - Invite sits beside the Members heading and opens a dialog: Email, a Role select with a hint, and store checkboxes.
  - The checkboxes show for Developer and Finance only.
  - A member's More actions menu holds Change role, a dialog like Invite without the email, and Remove, which confirms.
  - An open invite has a Revoke button. A member who isn't the owner sees their role and Leave team, which confirms.
- The invite page (`/invite/<token>`) is laid out like Stop reminders: the logo, then one centered panel.
  - Signed out, it shows the sign-in form under a line asking for the invited address.
  - Signed in, it names the team, then a details list (Role, Sent to, Signed in as, Expires), then Accept invite.
  - Signed in with another address, it says so in red with Sign out in place of Accept.
- Navigation by role (D-93): the sidebar, the phone tabs, ⌘K and the account menu show only the pages a role can use.
  - A role without the money pages has no Receive button and a bell with invoice events only.
- Jobs (R-101) sits in a freelancer's Get paid group after Payment links. It is laid out like Clients:
  - The toolbar searches the title and client, with New job at its end (in the top bar on phones).
  - The table shows the job, client, total, state and created day.
  - Below xl the rows stack, as on Clients: the title, then the client and state, with the total on the right.
  - The state is "Waiting for acceptance" or "Accepted, 1 of 3 paid".
- New job is a step form under Jobs: Work, Client and Payments, with the client's quote as its preview.
  - Client works as on New invoice: a saved client fills the fields, and Name and Billing email are required.
  - Payments are rows like an invoice's items: title, Amount in USD and Days to pay, with a remove button each.
  - Add payment and the total follow the rows; a checkbox makes the first payment the deposit.
  - Without billing details it shows the same empty state as New invoice, which comes back here.
- A job's page opens with `DetailHeader`, as payments and invoices do: a briefcase tile, the title with Waiting for
  acceptance (neutral) or Accepted (success), "For <client>" and "Made <day>", the total as the figure and, until the client
  accepts, Delete job in the More actions menu. It has no next-step sentence: each payment's row says what to do.
  - From extra-large screens, Payments and Scope take two thirds; Client's link, Record and Billed to take the rest.
  - A delete the client's acceptance beat says so in a toast, and focus moves to the heading.
  - On phones Mark done (lime), Change, Copy and Open are the page's tiles, as each applies, with More actions last.
    - A payment is two lines beside its number: its title and amount, then its invoice or trigger and its status or days to pay.
    - Payments, Scope, Client and Record follow in that order. Record is one line that opens.
    - Who accepted is in the Record there.
  - Once accepted, the next payment without an invoice has a small secondary Mark done button (R-103).
  - It opens a dialog: what it bills and to whom, an optional delivery link, Not yet and Mark done and send.
  - Marked done, focus moves to the new invoice's number, and a toast says whether the email went.
  - A payment marked done shows "Done <day>" and its Delivery link, which opens in a new tab.
  - Once accepted, a secondary Propose a change button sits under the total while no change waits (R-106).
  - It is gone once the job is finished: the last agreed payment is done. A deposit-only job keeps it.
  - It opens a dialog: what the change is for, Amount in USD, Days to pay, then Cancel and Propose change.
  - A change's line starts with "Change" in ink, then either that it waits for the client, out of the total, or who accepted it.
  - A waiting change the client was emailed about adds where its link was sent.
  - A waiting change has a small secondary Withdraw instead of Mark done; focus moves to it once proposed.
  - Withdrawn, a toast says so and focus moves to the Payments heading.
  - While a change waits, the final payment says in quiet text that its invoice waits for the change, instead of Mark done.
  - Proposed, the toast names the address the link went to, or says to send the link when no email went.
  - Refused because a change waits or the job is finished: the dialog closes, a warning toast says why, focus goes to Payments.
  - Payments (left) list how each is invoiced and its due days, then its invoice number and status pill. Once
    accepted, its header says "n of m paid".
  - Scope follows Payments when there is one.
  - Client's link (right) is the shared `CopyValue`: the quote address with Open (a new tab) and Copy at its end, and
    who has to accept or who accepted as its note.
  - Record (R-104) follows Client's link as the kit `Timeline`, as on the invoice page: one done entry per
    event, oldest first, with its time.
  - Its events: Quote made, Accepted by (with the email here), each step marked done with its Delivery link, each
    invoice made, each invoice paid.
  - A change adds Change proposed (its title and amount) and its acceptance (with the client's email here).
  - Billed to follows Record, like an invoice's.
- Invoices table (R-253): one line per invoice, as the template's list draws it.
  - Columns: Invoice (the icon with its network, then the number), Client, Title, Store, Due, Status, Amount.
    - Amount is the last figure, as on the other money lists; the copy button follows it.
  - A late invoice's due date is in the warning color; on hover it says how many days late.
  - Closed checkouts read "Closed unpaid" or "Closed, partially paid", the history's words.
  - From wide panels a copy button ends each row that can still be paid; it copies the pay link.
    - It shows only while the checkout is open, as Copy link does on the invoice page.
  - Needs attention sits above the search: what is left to pay in the late and partly paid invoices.
    - From wide panels it is one card: the total, then the two most urgent invoices, each opening its page.
    - Narrower, it is one warning-tinted strip that opens to every invoice it counts.
    - On phones the strip is one line: how many are late or partly paid, and the total.
    - Nothing shows while it loads or when nothing needs attention. Requests have none.
  - Phone rows (`invoiceRow`) are a payment's rows, under day headings; a client's page lists its invoices the same way.
    - "INV-0012" and a quiet time with the amount at the end, then the client and the status.
    - While it can still be paid, "Due Nov 20" takes the time's place.
    - A request shows its note in the client's place, and a client's page the title.
- Activity rows name what happened in Event, and who and what for in For ("Mara Ilić" then a quiet "INV-0012", or "order-1042").
  - So two invoices for one client never read the same.
  - A deposit split between the owner and the payer reads "Payment received" with an "Extra held" label.
  - Pages follow the API's cursor.
  - Activity is a one-line table like Payments and Transactions: Event, For, Date, Status, Amount.
  - The network is the logo on the row icon, at every width.
  - Narrower than the table, rows are two short lines under day headings; the whole row opens it.
  - A deposit opens its payment, an invoice row its invoice.
  - Requests use the Invoices table without Client, Due and Store; the note fills the Title column.
  - Money held for the payer is theirs: its amount and icon stay ink, never the success green.
- Activity on phones: the event, its time and the amount, then who it was for and the status.
  - A confirmed payment names no status.
  - An invoice in several tokens leaves out "Any network": its USD amount says so.
- Invoice detail below large screens reads like an app screen (see the invoice page under Checkout).
  - On phones its top is centered: the token's logo, the money's label, the figure, then the status.
    - Then the client and the number, and the one sentence when the state adds a fact.
    - Once settled the label is In your wallet with a check, and no status follows.
    - The invoice's title is a Details row there.
  - The main actions are tiles under it on phones, by state, with More last.
    - Copy link (lime), QR code and Pay page while it takes money. Share is in the More sheet.
    - Reopen checkout and New invoice once closed part paid; New invoice once closed or canceled.
    - View payment and Receipt PDF once paid.
  - Tablets lead with Back and More actions, then the client as the large title, or the number without one.
    - Show QR code and Open pay page are rows under the amount card, and the main actions wait in a bar above the tab bar.
  - The QR code opens in a sheet.
  - More actions opens a sheet: Edit, Check status and the menu's items. Until paid, View payment is there too.
  - The money line follows the tiles on phones, and sits in the amount card on tablets.
  - Then Progress as a vertical timeline, Billed to, Items, Details and Document history.
  - On phones Document history shows its title, and a tap opens it. Its All, Changes or Emails control is left out.
  - Details are statement rows, the term on the left and its value on the right; a note stacks under its term.
- Notifications: one switch row, Payment emails, with the address under it (see Controls).
- First run (R-50): while `/v1/me` has no `onboardedAt`, `/app/onboarding` shows standalone steps instead of the shell.
  - Every step: the logo where landing and sign-in put it (`SiteBar`, plain), "Step 2 of 5" and Sign out at the right,
    then the question and its fields in one column.
  - Motion: each step rises in (`fw-pop-in`, slow).
  - The step sits in the middle of the space below the logo's row from sm up.
  - The heading is 30px, semibold on phones, balanced across its lines.
  - The footer: Back on the left, the main action on the right; Skip for now or Not now sits left of the main action.
  - Phones: the main action spans the foot; Back and Skip share one row under it, in two equal quiet buttons.
  - Back shows on every step after the first. After the save, the details stay editable and save again as billing details.
  - Once the save made the profiles, Back stops at the first details step: the uses can't change.
  - Passkey and Ready are centered; on phones their content sits in the middle of the space above the footer.
  - Getting paid shows `AssetSelection` as a card, and as a plain section on phones.
  - Use: four choice cards (any number) in two columns, the profile each sets up as a badge by its mark.
    - Phones stack them, with the mark beside the title and the badge under the hint. Skip setup sits at the footer's left.
  - Details, once per new freelancer or business profile: name, contact email (the sign-in email first), country and
    address, with no hints under them, beside the invoice they make (`InvoiceDocument`).
    The preview's client, items and total are an example, said under it.
    Building with the API also asks an optional website.
    Skip makes the profile unnamed; its billing details wait for the setup guide.
  - Getting paid: one "Test networks only" notice with Circle's faucet, then `AssetSelection` with the profile's defaults.
    Skip keeps each profile's own defaults.
  - Passkey: a large mark, the question and the points centered; Back, Not now and Add a passkey.
    Left out when one is linked.
  - Ready: the kit `SuccessCheck` drawn large on a soft green circle, centered with the question and summary.
  - Ready: one main action per goal (first invoice, payment link, test API key or the wallet), the faucet and the docs'
    first test payment, then Go to overview. Each action opens its own profile; Go to overview opens the new
    freelancer profile, else the new merchant, else the personal one (D-73).
- Onboarding checklist: the setup guide at the sidebar's foot (see App shell), never a card on the overview.
  Steps come from data: passkey linked, billing details (freelancer), first invoice or request, first paid in full,
  first final money in. Skipped steps are remembered per profile in the browser.
- Client, store, link and job form pages stop at 72rem (`max-w-6xl`), with the preview beside the fields.
  - New invoice and Request money use the full content width. Settings pages sit in the settings frame (48rem).
- New profile: "Add a profile" over the form (37.5rem), beside a preview (22.5rem) from lg up, centered in the page.
  - The heading shows at every width; the header's breadcrumb still names the page.
  - Two type cards side by side, each with what it includes, then the optional name.
  - On phones it is a full-screen form: the cards stack without that list, and Create profile sits at the foot.
  - No intro line under the heading.
  - The preview lists the user's profiles with the new one marked New. Tablets show only the new row, and phones none.
    - A row shows the kind under the name only when the name is not the kind itself.
    - Three one-line notes follow: its own wallet address, its own balances and clients, billing details next.
  - The footer: Cancel on the left; the owned count ("5 of 10 profiles") and Create profile on the right.
  - At the cap Create is off and the cap message shows before any try.
  - In Billing details each field group is a full-width panel with its title ruled off: Contact, then Address and tax.
  - In a step form a field group is a titled section of the form's card (see the step form layout).
  - Inside a group, short fields pair up in two columns from small screens up.
  - The pairs: how the client pays and the network, title and reference, name and email, country and tax ID.
  - Request money's Your name keeps one column of the two.
  - A note, an address, an invoice's return link, a choice row or a list of rows takes the whole row.
  - A lone date keeps one column, in line with the dates above it. Phones keep one column.
- Below large screens New invoice and Request money are steps: Customer, Items, Details, Review (a request has no
  Customer step). From large screens they are the editor described below, with Create invoice in its bar.
  - A `Stepper` heads the form: a check on finished steps, which go back to them, the current one ringed.
  - Every step stays mounted, so Back keeps what was typed and the last submit reads every field.
  - Continue checks only its step (a customer name or email; the amount or items). Create invoice checks
    everything and returns to the step that holds the first error.
  - Customer checks a typed email's form on Continue; the email itself stays optional.
  - Details, as the template draws it: Title beside PO or reference, then Note to the client.
    - Dates: Due date at a field's width, then "Checkout closes after" (1 hour, 1 day, 7 days, 30 days, Custom).
    - Every hint on the form is one short sentence.
    - A step fades in from a slight lift; More options opens and closes by height; new lines fade in.
    - A close before the due date's grace shows as a warning-tinted box with its icon.
    - More options folds Return link, Supply date, reminders and the monthly repeat.
    - It opens by itself when one of its fields has an error.
  - Review is a bordered list; each row ends in a small Edit link that opens the row's step.
    - Customer shows the name and email; Items shows the count and total.
    - Client pays shows the amount in bold and the network; You receive names a fee the owner pays.
    - Due date, then Checkout closes: "7 days after it is created", or the custom day.
    - Under it a quiet note says what comes next: the pay link, and emailing it when the client has an email.
  - The footer holds Back (or Cancel), "Step 2 of 4" in the middle, then the main button at its end.
    - The main button names the next step: "Continue to Details". On Review it is Create invoice.
    - A failed check shows its error under the field and focuses it; the footer never counts errors.
    - Create opens the step that holds the first error and focuses that field.
    - Below large screens a Preview button sits before the main button; from large screens the preview is always
      beside the form and Review is not a step.
  - On a phone the form is the whole screen (R-252, see [Phones](#phones)), and the footer holds Preview and the main button.
    - The client's address, country and tax ID wait behind one button, unless one is filled in or wrong (`OptionalFields`).
- New invoice, clients, stores, payment links and jobs share the step form layout (`shared/components/step-form.tsx`):
  - No intro line under the page title, and no note under the preview's title.
  - On tablets the form is one card: the stepper in its head, the step's fields, the footer with its
    buttons at its foot. The page scrolls; the footer sticks to the bottom, above the tab bar.
  - On phones it is the whole screen, with no card and only the main button at the foot. Continue goes back to the top.
  - From large screens (1024px) the page is an editor that fills the screen; the sidebar and header step aside.
    - A bar on top: Close (an X), the page's name, the Test mode badge, then Cancel and the main action.
    - Every section shows at once, a hairline between them, in a 40rem column on the left; no stepper, no Continue.
    - The preview fills the right column on the second surface. Each column scrolls on its own.
    - Save checks every field and focuses the first error.
  - Inside it a field group is a titled section, not a panel of its own (`FlatFieldGroups`).
  - While its data loads the page shows the editor's shape (`EditorSkeleton`), so nothing jumps when it arrives.
  - A preview of a PDF (a client's Billed to) is light paper in both themes; a preview of a page (the pay page, the
    quote) follows the theme, as the page does. The preview's own card is the only card: no panel around it.
  - Clients: Contact, Address and tax, On invoices; the preview is the Billed to block as invoices print it.
  - Stores: Store (name, checkout close, allowed origins), Brand, Accepted assets (when the profile has any).
    - A new store can pick its logo in Brand; it previews at once and uploads right after the store saves.
    - The preview is the pay page header, an `AssetStack` of what a payer can use, and the checkout close.
  - Payment links: Link, Amount, Limits; the preview is the pay page with the amount or range and the limits.
    - Limits holds two switch cards and the last day: Reusable, on by default, opens Payment limit inside its card.
    - An empty Payment limit is no limit. Off, the link takes one payment.
    - The link is on is the second card.
  - Jobs: Work, Client, Payments; the preview is the quote with its schedule and total.
  - Editing opens every step from the stepper (numbers, no checks) and puts Save on each step beside Continue.
    - On phones the steps are tabs under the bar, and Save is the one button.
  - Continue checks the step on screen; Save checks everything and opens the step of the first error.
- New invoice and Request money: each field group is a titled section of the form's card (`FlatFieldGroups`).
  - New invoice opens with Customer, because who is billed comes first.
  - Customer asks "Who are you billing?": a business (Legal name, tax ID) or a person (Full name, no tax ID).
    Both have email, address and country, as on the client form. A saved client sets the choice.
  - A freelancer or merchant without billing details sees an empty state in place of the form (R-92).
    - It says the invoice needs them and offers Add billing details. Saving them there, or Cancel, comes back here.
    - A member who can't save billing details gets no button: the line says to ask the owner or an Admin.
  - Supply date (R-89, optional, any day) sits in More options. The invoice page lists it in Details after Created.
  - Send payment reminders (R-97) is a checkbox in More options, with a quiet line under it.
    - A saved client sets it from its default; Duplicate copies it unless the client stopped them.
    - Checked without a due date or client email, it shows an error there.
  - Repeat every month (R-99) follows, the same kind of checkbox and line.
    - Checked, it shows Last due date (optional, from the due date on). Duplicate leaves it unchecked.
  - PO or reference (R-90) sits beside Title, filled from the saved client's default when the client has one.
  - Add agreed value is not on Request money. It shows three fields in one row from small screens up (R-93).
    - Agreed in (a searchable currency list), Agreed amount and Agreed on (today, no later day).
    - A remove button, and a quiet line that the client still pays the amount above.
    - The invoice page lists Agreed value in Details after Supply date.
  - Picking a due date switches Checkout closes after to Custom on the due date plus 60 days (D-80).
    - One quiet line says why. A close the owner picks before that day stays allowed, with the warning box.
  The Items step reads like the invoice (R-252): How the client pays beside Network and token, then one bordered box.
  - Phones drop the box and its soft ground: the parts sit on the page.
  - The box holds the amount field, or the item rows; then the totals on a soft ground; then the agreed value.
  - It opens on the amount; Add item turns it into the first row, the amount becoming its price (R-88).
    - A row's price counts toward the subtotal at once; Continue asks for its description.
    - Removing the last item leaves its total as the amount.
  - The amount's hint is "Min 1 USD", or the token's symbol for one token.
  - While the first fee is priced, the fee, You receive and an unknown Client pays show placeholders, not words.
    - A new price keeps the last fee over it, dimmed and busy, until its own fee arrives; Continue waits for that.
  - From small screens up the rows sit under one quiet header: Item, Qty, Price and Amount, each naming the unit.
    - The field labels are for screen readers only there, and an X at the row's end removes it.
  - On phones each item is a block: its description, Qty beside Price, then "Amount 1.00 USDC" and a red Remove.
  - A line the token can't hold shows its error under the field it belongs to.
  - The totals are Subtotal, Network fee, Client pays (larger, ruled above) and You receive.
    - Network fee carries a small switch, "You pay it" or "Client pays it", and reads "− 0.06 USDC" or "+ 0.06 USDC".
    - While the fee is priced a quiet line says so; without a quote the fee and You receive read "—".
  - Add agreed value is a ghost button with one quiet line under it; pressed, its three fields take its place.
  The invoice page lists the items in an Items panel, only when the invoice has lines, the same on every width.
  - Each row is the description with "qty × unit price" quietly under it, and the line's amount on the right.
  - Past 10 lines, the rest wait behind Show all n items.
  - Then Total. When the client pays the fees, Subtotal and each fee above 0 come first, so the rows add up.
  New invoice uses the step form layout above: the card and the preview fill the screen and scroll on their own.
  - Its tabs are Invoice, Payer page and Email; switching keeps every typed value.
  - Invoice draws the PDF (`InvoiceDocument`): A4 pages in mm with the PDF's blocks, sizes, Noto Sans face and page
    breaks, on white paper in both themes. The number reads Draft until the invoice exists.
  - When the payer picks the token, Pay this invoice says "Pay <amount> in one of the available options." and how
    to pick; it never lists the networks. A fixed token says the exact amount, network and contract.
  - Payer page shows the pay page's first screen; Email draws the sent-invoice email with its words, from
    apps/backend/internal/notify: header image, greeting, the amount, the details, the button and the footer.
    - Until the invoice exists it says "sent you an invoice" where the email names the number.
  - The preview is one panel: the three views as a small switch, then Zoom out, the level, Zoom in and Fit page.
    - Fit page shows a whole A4 page; the levels are 50, 75, 100 and 125%. The page sits on a sunken canvas that scrolls.
    - Under the invoice a quiet line says the page count.
    - The form's card takes 35rem here, so the page beside it stays readable.
  - Below extra-large screens the footer's Preview button opens it as a sheet over the form.
    - In the sheet Fit shows the page's whole width, so it stays readable; the pane scrolls down it.
    - In the sheet the three views span its width; zoom out, the level, zoom in and Fit sit on a row under them.
    - The sheet ends with "Back to Items, where you left it"; the form stays as it was.
- Money actions are round icon buttons with the label underneath; on phones, square tiles that share the full width.
  - Only the view's main action is filled with the lime. Other working actions are quiet, and coming ones are subtle.
  - `ActionRow` starts them at the left from small screens up.
- Personal overview actions: Receive (lime, the QR icon), Request, Send, Transfer, Withdraw, in one row with a narrow
  gap on phones. Send and Transfer open the Send sheet; Withdraw is coming. Transfer shows only when the owner has
  another profile with a wallet.
  Request (also in ⌘K) opens the Request money page (R-71) with amount, note, checkout expiry and the name the payer
  sees, then opens the new request with its pay link. A personal profile's invoices are Requests in the sidebar, list
  and breadcrumb.
- A disabled action says why in its accessible name and shows "Coming soon" in a tooltip on
  hover, focus or tap; no notice text is added to the page.
- A toast reports a payment detected or settled while the app is open, or confirms a finished save or change.
  A payment toast uses the bell's
  words and names the payment: "Payment received" or "In your wallet". Field errors and anything that needs an answer stay inline beside
  their field or form; a failed row action with no field beside it says so in a toast.
  When the api's error code names the problem, the message says it and the next step (`failureText`).
  Toasts sit top right on desktop and above the tab bar on phones, as stacked surface panels with the float shadow.
  Up to three stack at once; hovering or focusing expands the deck, and swiping right dismisses a toast.
  Each leaves after 5 s unless hovered, focused or the tab is hidden, with a close button.
  The same toast again replaces the one shown and starts its 5 s over. They enter from the edge they sit on and leave faster than they came. Screen readers hear them through a
  polite live region.

## Checkout

- Document-free checkout shows "Checkout" under the payee and offers no invoice PDF.
- Issued invoices, and payment-link checkouts stored as invoices (R-141), keep their invoice labels and PDF.
- Both offer a receipt once the payment is paid.

- `/l/<slug>` (R-142), a payment link's page, is split as the invoice checkout below, with the same backdrop and footer.
  - Left: the payee tile and name with "Payment link" and the Testnet badge, the link's title, then the amount in
    USD (fixed) or its range (open).
  - Right, in a card in the middle of the screen's height: "Pay with stablecoins", "You pick the token and network on
    the next page", an Amount (USD) field for an open link, then Pay.
    - The field's hint names only its limits: "Min 1.00 USD", or "Min 10.00 USD, max 500.00 USD".
    - An amount outside them says so in the same words.
  - A link that is off, ended, full or unready explains why, with no Pay.
  - Pay first records one purchase identity, original amount and offer version in the URL.
  - Returning or refreshing offers Continue payment and Start another purchase; independent visitors never share an attempt.
  - Uncertain failures preserve that identity; changed offers require reviewing a new purchase.
  - Pay keeps the link's page as it is, with the button busy, until the checkout's invoice is read.
  - The checkout then opens whole: no placeholder or empty page between the two.
  - On phones the payee, title and amount are centered, and Pay sits at the foot.
    - An open link's amount is typed as large as the figure, with its limits under it.
  - A failed Pay shows the pending purchase and moves focus to its heading.
  - Start another purchase moves focus to the amount or offer heading.
  - A bad amount shows on the field and focuses it; a busy or failed Pay says so under the button.
- Each step of the checkout's pay panel moves, never jumps:
  - A part a step brings rises 4px and fades in on `duration-base`: the picker, Show address, the chosen option's row,
    the address, what was seen.
  - What a step replaces goes at once.
  - Phones only fade: a part that moved would carry the fixed main action away from the screen's foot.
  - The network's line under the amount keeps its place while the payer picks, so its text arriving moves nothing.
- `/pay/<token>` (R-68) is the payee's page, laid out as hosted checkouts split it. It has no Forwend header: Forwend
  shows only in the footer.
  - From large screens the page is two halves that fit one screen, with no page scroll for a usual invoice.
    - Left half: the summary on surface-2 (the pay card's surface in the dark theme). Decorative ridges
      run along its foot at 70%, under one soft wash in the store's color or brand lime. Its content is at most 26rem
      and ends 4rem left of the center.
    - The payee row leads it, with the Testnet badge at its right; then the amount, the items as plain rows, the
      reference, dates, note and PDF link. "Payments by Forwend" and "Need help?" sit at the half's foot.
      - Muted text with Forwend's name in ink; a short vertical rule parts the links, never a dot.
    - Right half: "Closes in …" at its top right like a header while the checkout can take money (warning color in the
      last 30 minutes). The pay panel, at most 28rem and starting 4rem right of the center, stands in the middle of the
      screen's height.
    - "Send only <token> on <network>." sits small under the amount, beside the code.
  - Phones: the payee's tile, name and the amount are centered, then the pay panel, so the payer reaches the address first.
    - The title, items, reference, dates, note and PDF link follow it. The reference and dates are rows with both ends used.
    - The panel is the page's one outlined card. "Closes in …" sits centered over it, until money is on its way.
    - The one action waits at the foot: Show address, then Copy address, then the receipt or the way back.
  - Left, top. It says only who asks and how much:
    - The payee name beside a square ink tile with its initial in the page color. No border or ring.
    - A merchant store's logo (R-135) takes the tile's place, in a light box as tall as the tile, without a border.
    - The box stays light in the dark theme too, since most logos are drawn for a light page.
    - "Invoice INV-0001" under the name; a payment-link invoice before its first deposit reads "Invoice" alone (R-141).
    - A test-mode invoice (R-143) shows the Testnet badge beside the payee; its tooltip says test tokens have no value.
    - The amount (tabular figures, featured size) and "on <network>". USD until the payer picks.
      - The token's small logo, its network on the corner, leads the "on <network>" line.
      - When the client pays fees, a muted line says "1,250.00 USD plus 0.05 USD network fee" (R-228).
      - Before a pick it holds the place "on <network>" takes, in USD; after a pick it sits under that line.
  - Left, then, as a hosted invoice page lists them:
    - Title, reference (R-90), agreed value (R-93) and due date: quiet rows with a small icon, no rules.
    - The note.
    - Replaced (R-129): under the canceled line, "This invoice was replaced by INV-0012. Pay that one instead." and a
      small Open INV-0012 button to its pay page.
    - Updates (R-128), when the issuer edited before payment: a small quiet heading over one line per change.
      - Newest first. Each line is the time, then "Due date moved from … to …", "Note updated" or "Reference updated".
    - Download invoice PDF: an underlined link with a file icon.
  - Right: one panel. While money is due, top to bottom:
    - Pay with: the one option as a token mark, or Network and Token selects (they scale to many chains and tokens).
    - The pay box says only what the page beside it does not (R-249). A direct payment's amount, network and
      document are in the summary, so its box holds the token and the button, and repeats none of them.
    - A Show address button.
    - The QR, and beside it You send, the exact amount, with the warning "Send only USDC on Base Sepolia." under it.
      - The warning has a warning icon and the small size.
      - Where a bridged look-alike exists, it adds "Native USDC, not USDC.e."
    - The address, full width.
    - The token contract as a short explorer link, and one exchange hint that names the network to withdraw on.
    - Phones stack them, centered (`PhoneSend`): the QR, a row each for the amount and the address, then the warning.
      - Each row has a copy icon at its end.
      - The exchange hint opens from "Paying from an exchange?". The contract link shows from small screens up.
  - Amount and address boxes:
    - On the surface, with the fields' quiet edge. Icon-only Copy actions. No nested button outlines.
    - The address is Geist Mono. First 6 and last 4 characters in the ink (medium weight); the rest quieter.
    - From small screens up the address is whole and on one line (R-78). Text scales with the field's width.
    - The copy icon sits beside the label, so the address keeps its full width.
    - Phones show it short, by the shared [Phones](#phones) rule.
    - A successful copy turns the icon into a check and announces the result.
  - After the address shows:
    - The picked network and token fold into one row with a quiet Change.
    - Change turns into "Confirm change". Only a second press starts over; leaving the button cancels. A payer who
      already sent can't switch by accident.
    - Under the address, one row: "Waiting for payment…" with a pulsing dot, and Check status on its right.
    - While resting after an empty check, the button shows the cooldown ("Check (5m)") with no extra line below.
    - Errors or unreadable networks still show on their own line below; the button never moves.
    - Money a check found turns the row into "Payment found - 0.10 USDC" with an explorer link and "Recording it now.
      Don't pay again." underneath.
      - No Check status then; while that answer shows, Change goes too, so a payer can't switch options and pay twice.
    - Nothing waits before the address shows.
  - While the invoice loads, placeholders sit in the loaded columns, over the left half's backdrop from large screens.
    - The payee row and amount on the left; a panel with Pay with's rows in the middle of the right half.
  - Canceled, or expired with nothing seen and nothing left to pick: the panel holds one closed state.
    - An icon tile, "Payment closed" or "Checkout closed", and the reason under it. No Pay with pickers.
    - It looks like an empty state, and it reuses the status line's live region, so it is announced.
  - Once money is seen:
    - The panel keeps its place.
    - Once the whole amount is seen on time, a soft box leads the panel: a shield icon, "Nothing more to do" and one line.
      - It never shows while part is still due, even when no address shows (a part payment being checked).
      - Money sent after the close is held and pays nothing, so it never counts toward that amount.
      - The line is "Don't send again. You can close this page."
      - No Paying with row follows: the first step names the token and its network.
    - Then the steps, as the kit `Timeline`: one sentence each, read top to bottom.
      - "We received your payment": the token's logo, the amount, the network and the time, one step per transfer.
      - Its short hash sits at the end of the title's line and links to the explorer.
      - "Base is confirming the transfer", then "Base confirmed the transfer"; the network's own name shows.
      - "<Payee> is paid" comes last. While more is due it reads "Partially paid" and waits with a still ring.
    - The step in progress carries the one status line. A hidden live region that stays mounted announces it.
      - Confirming shows "6 of 12 blocks, about 2 min left, final around 2:41 PM"; a part never breaks in two.
      - Its ring fills as blocks pass, and turns until the first block passes. No bar repeats it.
      - It stays current until the API books the money: final on chain but not booked is still confirming.
      - A delay changes the line, never the steps: "Confirmation is taking longer than usual." No time is promised.
    - A step that finishes fades its check in where the ring was.
    - One line for what the steps can't say: the block count, "Awaiting confirmation.", or what is left to pay.
    - Money over the amount: "Overpaid by X", with How to get it back on its right.
      It shows under the payments while confirming and on the receipt once paid (D-24).
    - Each payment with its amount, time, short hash and explorer link.
    - The address stays only while money is still due.
  - Pay with another token (D-123, R-236 to R-238), on a live invoice with an open Base USDC option:
    - Under the Pay with heading, two tabs: Stablecoin and Any token (`PayWays`, the kit's `SegmentedControl`).
      - They show only where another token is offered, and only before an address shows.
      - Any token turns the section into the cross-chain panel; Stablecoin goes back.
      - Each box draws its own tabs; the one that appears takes the keyboard focus the other had, once.
      - Once an address shows, the token folds into one row with Change, as a direct payment's does.
      - That Change takes two presses (R-68) and goes back to the price, where the tabs are.
    - Choose a token opens a wide sheet: chains on the left with a search, the chosen chain's tokens on the right.
      - "Powered by NEAR Intents" closes the picker, centered, using `PoweredByNearIntents`.
      - The first chain is chosen; popular chains come first. A token search looks across every chain.
      - A phone has no room for both, so its sheet is two steps (R-236):
        - First the networks, one full row each: logo, name, how many tokens, a chevron.
        - A tap shows that network's tokens under a Back row with the network's logo and name.
        - With the keyboard, Back takes the focus on the way in, and the network's row on the way out.
        - After a tap the list itself takes the focus, so no ring shows.
        - The token search sits on top at both steps and looks across every network.
        - A list that takes another's place fades in from a slight blur (`fw-step-in`); nothing slides.
      - While the tokens load, the sheet shows a search bar and six rows of its own shape.
      - Each row shows its logo, the symbol over the chain, and "About …" at the right (R-246).
        - Popular chains and their own tokens show the logos Forwend draws.
        - Any other token or network shows the logo file the web ships (R-250, `StoredLogo`), from Forwend's own origin.
        - The files are small WebP images in `apps/web/public/logos/`, named by CoinGecko id or by 1Click's chain code.
        - One with neither, or whose image fails to load, shows its first letter in the logo's place.
        - "About" rounds up as You send does and adds 1Click's 1% slippage, so the two read alike (R-244).
      - A token NEAR Intents needs more from than is due is greyed and can't be picked (R-242).
        - Its row says "Tron", then "Needs at least 100.00 USDC" on its own line, and drops "About …".
        - It sits under the tokens that fit.
        - The row's own line is the whole explanation: no note under the list repeats it.
    - A price NEAR Intents refuses says it can't convert this token now; a refund-address line is only for a quote.
    - After a pick: the token row with Change, You send, the refund address field, then Show address.
      - The token row shows the token's logo with its chain's on the corner, then both names.
      - You send (R-249): the amount in large type, then one line per fact the page says nowhere else.
        - "Conversion and network fee" with "≈ 0.02 USD" and a question icon.
        - "Price buffer of 1%" with "Unused part returns to you"; "Refund fee" when above 0; "Arrives in".
        - When the unused buffer is not above the refund fee, that line reads "Less than the refund fee" instead.
        - Never the invoice's own amount or the chain again: the summary and the token row say them.
      - Both Change buttons are the quiet ghost button a direct payment's Change is.
      - The question icon's tooltip says "NEAR Intents fee + network fee".
      - "Powered by NEAR Intents" follows, centered and muted: NEAR's mark and the words (`PoweredByNearIntents`).
      - Picking a token on another chain clears the refund address: one chain's address is not another's.
      - The refund field's hint: "Use your own wallet, not an exchange."
      - Amounts a payer sends round up: a stablecoin to the cent, another token to 5 significant digits.
    - The deposit address shows as the direct one does: QR, You send, "Send only USDT on Tron.", the address.
      - Under it, three lines in You send's style: Price held (mm:ss), Refunds go to (the short address), Refund fee.
      - The short address is the kit's `TruncatedAddress`: hover, focus or a tap shows it whole in a tooltip.
      - A warning line with its icon follows only when the unused slippage is not above the refund fee.
      - Powered by NEAR Intents closes the step, centered. No panel, no fold, no paragraph of small text.
    - Loading keeps its place and fades in:
      - While the price comes, a placeholder has You send's shape: a label, the amount, four lines, the credit.
      - The refund field and Show address under it stay about where they are; the price fades in.
      - While the signed answer is checked, a placeholder has the QR, the amount field and the address box.
    - When the window ends, the address and QR blur behind a card: "This price expired" and Get new price.
      - The card says "Already sent? Wait here": a deposit seen later still shows its progress.
      - The blurred part is inert, so its Copy buttons can't be reached.
      - A changed amount shows a warning strip "The price changed" with both amounts and Understood; the QR waits.
      - The same amount shows "New address. Send only to this one."
    - Once 1Click saw the deposit: "Nothing more to do", then four steps and Powered by NEAR Intents (R-243).
      - "We received your payment": the payer's token logo, amount, chain and time, with every origin transaction.
      - "Converting to USDC" draws the payer's token and USDC on Base with an arrow between them.
        - Its line says "NEAR Intents is exchanging it."
      - "Converted to USDC": the USDC logo, the amount that arrived on Base, the time and its transaction.
      - "Base is confirming the transfer" shows the block line and the filling ring, as a direct payment.
      - Once final but not booked it says what the direct box says, such as "Awaiting confirmation."
      - The payer's chain links to a known explorer, else to 1Click's own https link.
      - A short deposit waits for the remaining amount in the second step, with the deadline and refund address.
        - No "Nothing more to do" box then: the invoice is still unpaid.
        - The originating tab shows a verified top-up QR and address for the exact shortfall before the deadline (D-124).
      - An overpayment or returned part shows under the timeline with the amount and refund address.
      - The box also stays away once the checkout closed, was canceled or is in review.
        - Past the deadline it says the money goes back to the refund address.
      - Refunded and failed leave one line above Pay with, naming the returned amount, refund address and quote ID.
    - The receipt adds Paid with (token logo, amount and chain) and Refunded (token logo, amount, refund address linking to the refund tx when available) or an overpayment note.
  - Receipt email, once money is seen and once paid:
    - The panel's last row is "Email me a receipt" with a mail icon.
    - Pressing it opens the optional field there, with Send inside its row and no hint line (R-82).
    - Before any money the row is not there: there is nothing to send a receipt for.
  - Confirmed returns show their recorded amount, network and latest transaction beside the payment record.
  - Conflicting evidence and exceptional authority movements show a short review notice and block sending.
  - Empty pending history does not hide the payment address. Observed money stays Confirming until its evidence passes.
  - Testnet appears beside the payee as a warning badge, never as a warning paragraph.

  - A closed option keeps the selector when another option remains available. Each address uses its own effective close.
  - Closed: one line that says so.
  - Paid: a left-aligned receipt replaces the panel.
    - On phones one green line with Paid and the time leads it. The Amount and Date rows go, as the page says both.
    - The Amount row leads with the token's small logo; the logo adds no height to the row.
    - The kit's `SuccessCheck` beside "Paid" and "You can close this page.": the circle draws, then the check.
    - Ruled label and value rows: Amount, Paid to, Date, and Transaction with a View transaction link to the explorer.
    - Download receipt, a full-width button. Primary; or secondary under a full-width primary Back to <host> when the
      invoice has a return link.
  - One state takes another's place softly (the kit's `StepTransition`): choosing, the address, any token,
    converting, money seen, paid. The new state fades in where it is and the box's height follows it.
    - A change within a state, such as a new block count, is no new state and does not animate.
    - Reduced motion shows each state at once.
  - The payer never sees the wallet transfer or status badges.
  - Held money gets one short line, such as "Overpaid by X", with How to get it back on its right. It opens Need help
    (D-118).
  - Once the money went back the line is gone, and the payer reads Recorded returns with the return's transaction.
  - Copy names the payee, or "the recipient". Never "the sender".
  - Footer: one quiet line.
    - "Payments by" with the mark and Forwend, opening the site in a new tab.
    - "Need help?" opens a dialog, so the pay box never grows. Short sections with headings, split by hairlines:
      - Check this page: where you are, scams and the unverified name.
      - Sent too much, too late or after it closed: held for you, returned through support.
      - Sent on the wrong network or token: support checks, and can't promise.
      - Email support opens a message with the pay link. The address shows as text with a copy button.
- No image and no glass. It takes the theme the app applies: the saved choice, else the system's.
- An invoice or request keeps its PDF link in every state; the receipt link appears once paid.
- When a refresh fails the page keeps the last read under a notice across its top (R-194).
  - It says "Can't reach the server. Retrying…", centered, with no button: the page retries on its own.
  - From large screens it spans both halves.
- PDFs open through the same-origin `/api` path. The invoice detail lists the invoice PDF under Documents.
  - Once paid, Receipt PDF sits with the page's main actions; Details lists both PDFs.
- While a payment confirms, the owner sees "Confirming (4/12)" and a small info icon (`ConfirmingStatus`).
  - It sits in the invoice header's status slot and on the payment page's deposit row.
  - The icon's tooltip gives the time left; it opens on hover, keyboard focus or tap.
  - The count is blocks passed of those the payment had to wait when first seen, from the API, so a reload keeps it (R-73).
  - The live status announces the count. The pay page shows its own line under the step.
- The kit's `PaymentTimeline` draws steps side by side; the landing's samples use it.
  - Done, now and next differ by shape: a filled ink disc with a check, a ring, and an empty circle.
  - The line to the next step is ink once a step is done.
  - Side by side, the path runs edge to edge: the first step at the start, the last at the end, the rest evenly between.
    - The first label starts under its marker, the last ends under it, and the others center under theirs.
  - The current ring fills only by real evidence (blocks passed, or the share received when partly paid, R-69).
  - Without a known share it turns; reduced motion keeps a still quarter. Nothing fills because time passed.
  - Up to four steps always sit side by side.
  - Five or more stack below 28rem of width: one upright list of markers beside larger labels.
- A test-mode invoice's page (R-143) has a warning Testnet badge beside its number, before the status.
- The invoice page (R-60) uses few words and says each fact once.
  - These rules are for large screens; smaller ones follow Invoice detail in [App shell](#app-shell).
  - The header: the file tile, the number, the status badges (the confirming count while confirming).
  - One quiet line under it: "<title>" and "Billed to <client>".
  - At its right, the next step, View payment, then Edit (R-127) and one More actions menu.
    - While the checkout can take money: Show QR code and Open pay page as outlined icon buttons, then Copy link (lime).
    - Show QR code opens a sheet with the pay link's QR. The page never prints the link itself.
    - Once paid: View payment and Receipt PDF. Closed or canceled: the next step (R-77), then View payment.
    - The menu: Check status while the checkout can take money (R-55), then Revise and Cancel while it can be canceled.
    - Duplicate always (New invoice filled from this one, R-91). Cancel is in the danger color and asks first.
  - The page uses the full content width.
    - From large screens a main column sits beside a 20rem side column (22rem from extra-large screens).
  - The amount card leads the main column: the money on the left, the money line on the right from large screens.
  - The money's label names the figure: Amount due, Still due, In your wallet, or Amount.
    - Not paid names the rest of a part-paid invoice whose checkout closed. A closed unpaid one reads Amount.
  - The figure is the page's one large type (`BigAmount`). A canceled invoice's figure is faded.
  - Under it the token mark with "USDC on Base", or "Client picks the token".
  - An overdue invoice adds one line, "3 days late.". No other state gets a line (R-77).
    - The status, Progress and Details already say the rest, with the dates.
  - The money line (R-228) is a ruled statement: "Client pays", then each fee with a minus, then "You receive".
    - The fees are Network fee and Platform fee.
    - Each term is a row, the term left and the amount right; the result is bold under a rule.
    - Once paid: "Customer paid − Refunded − Held for the customer − each fee = To your wallet".
    - The last term reads In your wallet once the wallet transfer has settled.
    - Refunded is the extra money returned to the customer, with the return's explorer link after the amount.
    - The extra not returned yet stays Held for the customer. The page has no separate line about returns.
    - A fee of 0 is no term. A line that would only repeat the figure is left out.
    - Partly paid, "Received X of Y" takes its place. Canceled, there is none.
  - One quiet line says why paid money still waits to reach the wallet (R-54), and one what Check status found.
  - The card's foot is the record as one step row: Created, Emailed, Pay page opened, Paid, then In your wallet.
    - The steps share the width; the last takes its own width, so the row ends at the card's edge.
    - A closed or canceled invoice ends on Checkout closed or Canceled, marked with a lock.
    - Done is a check, now an accent ring, next an empty circle; each step shows its short date.
    - Pay page opened shows how many times instead: "Once" or "3 times".
  - Details says the times: Created, Paid, Checkout closes ("Checkout closed" once past) and, once canceled, Canceled on.
  - Its progress and every transaction show once, on its payment page: View payment opens it.
  - Motion: the page fades in over its placeholder, and a new state fades in the amount card. Polling moves nothing.
  - While it loads, placeholders keep the page's shape: the header and its buttons, the amount card, then each panel.
    - Panel titles show at once; only the data is a placeholder.
  - Under the amount card, the main column holds Items (only with lines) and Document history.
  - Document history (R-124) ends the main column: a ruled table of changes and emails, newest first.
    - Payments are left out: the payment page shows them.
    - Columns: Event, By (You, Payer, Forwend), Details and Time, which sits on the right.
    - Event is the short name in medium weight after a dot in its category's color: changes subtle, emails info.
    - Details holds what the name leaves out, such as a new close or a moved due date.
      Without any, a quiet dash.
    - An email's Details say who it went to, or a reminder's step: "On the due date".
    - A Revise's rows name the other invoice: "By INV-0012" on Replaced, "Replaces INV-0007" on the new one's Created.
    - Reminders stopped says it came from the reminder email's stop link.
    - Time is the short date and time; the year shows only for another year.
    - Under 36rem of panel width each change is two lines: the event with the time on the right, then By and Details.
    - A small segmented control in the head shows All, Changes or Emails.
    - Under the table, ruled off, one quiet line says how often the pay link was opened, first and last (R-125).
    - An invoice without a pay link (R-114) has no such line.
  - The side column holds Billed to, then the details panel (empty rows left out).
  - Billed to: the client, then Email the client (R-94), Payment reminders and Repeats every month.
    - One quiet line under Email the client: "Emailed Oct 23", or "Sending to <address>…".
    - Email the client gives way to "You can send it again after <time>" for a day; focus moves there.
  - From is a Details row, stacked under its term. The PDFs are a Details row.
  - Your memo (R-127) is a Details row after the note: the owner's own text, stacked under its term.
  - Replaced by and Replaces (R-129) are Details rows after Canceled on, each the other invoice's number as a link.
  - From shows "None on this invoice" with a link to add billing details when there are none.
- An expired or canceled invoice's next step sits with the page's main actions (R-77).
  - New invoice (lime) opens New invoice filled from it; the status badge and Details say what happened.
  - While the API's `reopenUntil` is set, Reopen checkout (lime) sits before it, and New invoice turns secondary (R-130).
  - Neither shows while its records are in review or the final ones are still being read.
  - A revised invoice shows neither: Details links its replacement.
  - Held amounts show on the payment page; the invoice only marks a late transfer as late.
  - Reopen asks to confirm in a dialog that names the new close and says it happens once.
  - Once reopened, focus moves to Details' Checkout closes row, which shows the new close.
- Revise (R-129) opens New invoice filled from the invoice, under a warning-tinted notice:
  - "This replaces INV-0007", then that creating it cancels the old one and its pay link shows the new one.
  - When the old one was emailed or its link opened, when and how often, and that money still sent to it is held.
  - Too late (money arrived, the checkout closed or it was already canceled): the form's error says it can't be
    replaced now.
  - When the invoice to replace can't be read, the page shows an alert with Try again and no form.
- Edit (R-127, R-128) opens one dialog in two groups, each a small bold heading over its fields.
  - Any time: Memo (a text area with "Only you see it"), Client email and Return link.
  - Before payment: Reference, Note and Due date, with a line that the payer sees these under Updates.
  - A request shows only Note there, as its form has no reference or due date.
  - The due date picker runs from today to the day the checkout closes, which its hint names.
  - Once money arrived or the checkout closed, the dialog leaves this group out.
  - A request has no Client email field.
  - Edit shows once the owner's read is in, so it never starts from another invoice's values.
  - Save changes saves every field and closes with a toast.
  - A refused value shows its error under its field.
  - However the dialog closes, it opens next time on what is saved.
- Payment reminders (R-96) follow the client in Billed to, ruled off, as a settings row:
  - They show with a client email, or while on after it was cleared, so they can be turned off.
  - The Payment reminders switch at the row's end, saved when flipped, with a toast.
  - Under it one quiet line: the schedule, "Reminders need a due date", or when the client stopped them.
  - Then each reminder: its step and "emailed <time>", "sending…" or "could not be sent".
  - Stopped by the client, the switch stays off and can't be turned on.
- Repeats every month (R-99) follows Payment reminders on each invoice of a retainer, ruled off:
  - Under its title one quiet line: the next due date and the day it is emailed.
  - With a Last due date, the line adds that no invoice is due after it.
  - Once no more invoices are made, the line says so; once stopped, it says when.
  - While it runs, a small secondary Stop repeating button. It asks in a dialog, since it can't be undone.
  - Once stopped, focus moves to that line.
- The stop reminders page `/reminders/<token>` is public, like the pay page: the logo, then one centered panel.
  - It asks "Stop payment reminders?" with one primary button, since mail scanners open links. On phones it sits at the foot.
  - Once stopped, focus moves to the heading "Reminders stopped", and one line names the invoice and its sender.
- The quote page `/w/<token>` (R-102) is public too, split as the checkout pages, with Forwend only in the footer.
  - Left half, on the same backdrop: the issuer tile and name with "Quote", the job's title as the heading, the total
    with "in n payments", then Payments, The work and From as plain sections.
  - Payments list how each is invoiced, its due days and amount, with the total under them.
  - Right half, in the middle of the screen's height: Accept this quote (what accepting agrees to, Your name, Your
    email, Accept quote), then the Record.
  - Phones read as the pay page does (`PhoneQuote`): the issuer, title and total centered, then one outlined card.
    - The card holds the payments as numbered steps. Once accepted, it leads with where the job stands.
    - The foot has the one action: Accept quote, then the payment to make, or Accept change.
    - An accept opens its form in a sheet, which says the total it agrees to.
    - The work follows the card. Then who accepted and when, From and Record, the last two as lines that open.
  - While it loads, both halves show placeholders of these parts, with two payment steps.
  - Once accepted, Quote accepted takes the form's place and focus: who accepted and when.
  - Pay the deposit is then the page's main button.
  - Another made payment shows a small Pay button while it takes money, else its number and status pill.
  - A delivered step links "See the delivered work" under its line.
  - A change's line starts with "Change" in ink, then either that it waits, out of the total, or who accepted it and when.
  - A waiting change has its own bordered form under its line: what accepting agrees to, the name, email, Accept change.
  - Accepted, focus moves to the change's line, which now says who accepted it.
  - A change withdrawn before the accept: a notice in danger text opens the Payments panel and takes focus.
  - The quote's and the change's forms are one consent form: the change's is the compact one.
  - Record is the job page's timeline, without the client's email.

- The embedded checkout `/embed/<token>` (R-168, D-117) is the pay page inside a merchant's page.
  - It is as tall as its content, never the screen; the merchant's page sizes the frame from `ready` and `resize`.
  - Height goes out at most once per frame, after layout, so a step's rise sends one change.
  - Until the checkout loads, the frame shows its own placeholders or its error with Try again; `ready` follows.
  - `layout=full` is the whole page. Inside a narrow frame it takes the phone layout, the pay panel under the amount.
  - `layout=element` keeps the payee row, the Testnet badge, the amount, Closes in and the pay panel.
    - It drops the title, items, note, updates and PDF: the merchant's page shows the order.
    - Paid offers no way back there, since the merchant's page goes on by itself.
  - In full, Back to the store opens in the top page, and only after the payer presses it.
  - The footer adds "Open in a new tab", the hosted page: the address bar then shows Forwend's address.
  - Need help? names the frame's host and says that a new tab shows it in the browser.
  - `theme=light|dark` picks the theme; without it the system's applies. Colors and fonts never come from the URL.
  - No focus moves on load: the frame never scrolls the merchant's page unasked.
  - Copy works when the merchant's frame has `allow="clipboard-write"`; without it, the select-to-copy fallback shows.

## API docs

- Public documentation uses `/docs` and nested routes in the web app.
- A restrained header provides branding, search, theme control and an application entry link.
- Desktop keeps page navigation left, readable prose center and a local heading outline right when space permits.
- Mobile uses labeled navigation and a collapsible local outline without squeezing the article.
- Search indexes page titles, descriptions, headings, prose and code samples; it opens a command panel.
  - The header button shows ⌘K or Ctrl K. ⌘K or Ctrl K opens it, and so does / outside a text field.
  - The panel sits near the top at one fixed height, so it never jumps. Only its results scroll.
  - The field leads the panel, with no title bar. A footer shows the keys: arrows move, Enter opens, Esc closes.
  - Under 640px it fills the screen: a 16px field with Cancel beside it, and no key footer.
  - It opens with a 200ms fade and a small rise. Results change in place, with no motion.
- Before anything is typed, it suggests four pages from the docs index (`DOCS_SEARCH_SUGGESTIONS`).
- Results group by page, at most five pages. The page is a group's first row, with its docs group at the end.
  - Up to three matching sections follow it on a rail.
  - Each row has one snippet around the match, cut between words. Matched words are marked with the olive tint.
  - The best match starts active, even when it is a section under its page's row.
- Every query word must match. A title beats prose, prose beats code, and a word start beats a match inside a word.
  - camelCase humps and symbols such as `_` start words, so "usd" finds `amountUsd`.
  - Matches inside words count only when no word starts with the query, and only for 3+ letters.
  - Code samples match only words of 3+ letters. A snippet comes from code only when the prose has no match.
  - The whole phrase, or a title that starts with the query, ranks higher.
- No match says "No results for “…”" with a hint, then the suggestions.
- Opening a result goes to its page and heading, then focuses the heading's link. Esc returns focus to the button.
- The search code and its index load when the panel first opens, so a docs page carries no search work.
- Guides teach complete tasks. API pages state methods, scopes, fields, responses and errors.
- Field tables align every cell to the start. A table without its own label keeps its caption for screen readers only.
- Code blocks fade at the side that still has more to scroll, since some systems hide the scrollbar.
- Disclosures use the chevron the FAQ uses, turning when open, instead of the browser's triangle.
- All examples distinguish test mode, server secrets, base-unit amounts and verified completion.
- The route helper keeps documentation paths separate from application destinations and API origins.
- The Terms (`/terms`) and the Privacy Policy (`/privacy`) use this layout under Forwend / Legal.
  - The side list holds the legal pages, and the header has no search.
  - Under the title: the last-updated date, then the pre-launch notice, then numbered sections.
- Until launch, the docs home and both legal pages say Forwend is in development (R-263).
- A `/docs#anchor` link opens its topic page (`LEGACY_DOCS_ANCHORS`); canonical metadata and sitemap entries follow the routes.

## Emails

- Every email is one layout (`apps/backend/internal/notify/layout.html.tmpl`): a header image, a white card, a quiet footer.
  - The page is 600px wide, built from tables with inline styles.
  - The card has a hairline and 16px corners, on the light grey ground.
- The header is `apps/web/public/email/header.jpg`: a misty olive valley with the logo in ink at its center.
  - It is 1200x300, shown at 600x150, and scales down on phones.
  - Mail clients don't show WebP or SVG, so it is a JPEG. The art is logged in [images.md](images.md#email-header).
  - The logo, mark and name, is set on the art in code, so it stays sharp and dark on the light mist.
  - Its `alt` is "Forwend", styled like the logo, on a mist-colored cell: the header still reads with images off.
  - It links to the site. It is the only image, and no fact lives in it.
- A test-mode email starts the card with an amber band: "Test mode: testnet tokens have no value." (R-143).
- The body reads like a short letter: 16px, line height 1.6.
  - It opens with "Hi <name>,": the client's name on invoices and reminders, the name typed accepting a quote on changes.
  - Without a name it says "Hi there,". Forwend keeps no person's name for an account.
  - Then a few short paragraphs. The first says what happened; the others say what it means and what to do.
  - The amount follows the first paragraph: 30px semibold, 26px on phones, tabular figures. A sign-in code takes its place.
  - There is no title and no status mark: the subject and the first sentence carry them.
- Detail rows (14px) only for facts the sentences don't give, ruled like a statement.
- A note, such as why money is held, sits in a soft grey box.
- One action: a soft button with a light grey fill (`--fw-sunken`), olive text (`--fw-accent`) and 10px corners.
  - Its padding sits on the link, so the whole button is the target. It is full width below 620px.
  - It is text, never an image.
  - A second useful action, such as the invoice PDF, is a plain link under it.
- Links are underlined olive, the button's color; lime in dark mode.
- The card ends with "Best," and **The Forwend team** in bold.
  - Emails sent for an issuer sign the same way: Forwend sends them, and a typed sender name is not checked.
- The footer sits under the card, left-aligned, quiet (13px, muted).
  - "Any questions? Contact <support email>" comes first, at 14px, when `SUPPORT_EMAIL` is set.
  - Then why it was sent, with its Email settings or Stop reminders link, then "Forwend, address".
- Type is the system stack: mail clients don't load Hanken Grotesk.
- Colors are the token values for both schemes, with `[data-ogsc]` rules for the Outlook app's dark mode.
  - In dark mode the card, text and button turn dark; the header image stays light.
- Dates read "30 Nov 2026", as in the PDFs. `html/template` drops HTML comments, so no Outlook conditionals.
- Invoice numbers, dates and amounts never break across lines, so "USDC" never sits alone.
- Email copy is plain and short: most readers know English as a second language.
  - Short sentences, common words, one fact per sentence. "We" is Forwend.
  - Money facts stay exact: amounts, tokens, networks, due dates, held money and refunds.
  - The subject starts with the event, such as "INV-0001 paid: 1,250.00 USDC".
  - The preheader adds what the subject lacks, such as the network or the due date. It never copies the body.
  - Copy uses real typographic characters: ’ “ ” –.
  - The plain-text part follows the HTML: greeting, paragraphs with the amount, details, note, actions, sign-off, footer.
- Invoice and receipt PDFs (`apps/backend/internal/document`) keep Noto Sans: it covers Greek and Cyrillic names.
  - Labels are sentence case, never tracked capitals; dates read "28 Oct 2026, 13:00 UTC".

## Theme and behavior

- An empty list, or one filtered to nothing, is one centered block in the list's place (R-75): an icon in a soft
  circle, a title ("No invoices yet", "No invoices match"), a line or the next step under it ("Clear filter and
  search"), as wide as the list and at least about half the screen tall. Inside an overview card it drops its frame
  and most of its height.
- A notice (`Notice`) is one short warning or danger line across the full width of its view or step.
  - At most one action sits at its end, such as Try again.
  - A notice with no way out can center its line (`align="center"`), as `ServerStrip` does.
  - It is for what concerns the whole view or step: a refresh that failed, a problem shown nowhere else, or Send's address warnings.
  - A failed refresh's notice stays while its retry runs, with its button busy.
  - Only a read that works removes it.
  - Plain words, never blame: say what happened and what to do, not whose money it is.
- Facts never share one line joined by " · ". Each gets its own span, column, badge or line.
- A page title has no subtitle unless the subtitle adds a fact.
- No arrow icon or glyph (→, ↓) after button or link text anywhere: forms, dialogs, onboarding, the docs and the landing.
  - A link that leaves the site ends with ↗.
  - A row that opens a page keeps its chevron at its end, and an icon-only Back button keeps its arrow.

- Apply the saved theme, otherwise the system choice, before first paint using `data-theme` on `<html>`.
  A part can force its theme with its own `data-theme`: invoice paper, logo boxes, the landing, sign-in and
  error pages stay light. Use the theme variant for theme-only differences.
  - The `dark:` variant follows the nearest `data-theme`, so it stays off inside a part forced light.
- A loading button shows only a centered spinner, at its own size and colors, and keeps its accessible name.
- Status changes keep row geometry stable. Labels accompany status colors. Mark all demonstration data as Sample.
- Use motion tokens; respect reduced motion. No scroll hijacking or layout jumps during state changes. Loading
  spinners and the hold button's fill (`data-motion="essential"`) keep moving under reduced motion; everything else stops. A pressed button
  scales to 0.98 on a fast ease-out (a round money action to 0.95), like a physical key; reduced motion keeps only the
  color change.
- Hero and footer artwork remain static in both themes.
- Receipt and product-preview transitions use motion tokens. Reduced motion keeps them still.
- The ⌘K dialog opens with no animation; it is opened by keyboard many times a day.
- Motion rules (the motion tokens; the only ones the app uses):
  - Press: a button scales to 0.98 (a round action to 0.95) on `duration-fast`; color changes use the same.
  - A transition that names no duration or easing takes `duration-fast` and `ease-out`.
  - The current page's mark (sidebar, tab bar, settings, profile sheet) moves with the page at once; only hover
    fades.
  - The raised pill of a segmented control or tabs slides to a new choice on `duration-slow` and `ease-out`.
  - Enter from an edge: a menu rises from where it opens on `duration-base` with `ease-out`, and closes at once.
    - A phone sheet slides up on `duration-sheet` with `ease-sheet`, and back down on `duration-base`.
    - Toasts enter and expand their stack on `duration-slow` with `ease-out`, and leave on `duration-base`.
  - A modal dialog and the centered sheet fade in on `duration-base`, and close at once.
    - No scale or translate: either would misplace a date picker opened inside while it runs.
    - The ⌘K dialog is the exception: no motion, as above.
  - Steps of a sheet (Send): the new step fades in place from a 4px blur, on `duration-base` and `ease-out`
    (`StepTransition`). Nothing slides: the content changes, not the place. The sheet's height follows on the same
    timing.
    - The first step shows at once: the sheet itself fades in. Reduced motion shows each step at once.
  - Disclosure: the chevron turns on `duration-fast`; the content appears without a height animation, since
    tables inside can be long.
    - A phone's `Fold` opens by height on `duration-sheet`, so what is below slides instead of jumping.
    - The landing's FAQ accordion is the exception: its chevron turns and its answer opens on `duration-base`.
  - A first-run step rises in (`fw-pop-in`) on `duration-slow`.
  - Data: typing, filtering, polling and new rows never animate. A list waiting for a new filter dims its last rows
    (opacity, `duration-fast`) and keeps their place.
  - A chart's columns grow once with `ease-out` on `duration-slower`; a spinner turns while work runs.
  - Placeholders show at once, so a tap gets an answer right away, and then pulse.
  - Reduced motion keeps them still.
  - A placeholder is the line color, and pulses to half opacity on `ease-pulse`, as shadcn's does.
  - Reduced motion removes movement and keeps every state change (color, text).
- Touch targets are at least 44px on touch screens; small controls keep their look and grow only their hit area. A
  segmented track, the list search and the header search triggers grow to 44px themselves (a scrolling track would
  clip a hit area beyond it).
  Icons that sit side by side on a phone use the `md` size, so their hit areas don't overlap.
- Target WCAG 2.2 AA, including text contrast, keyboard access and accessible status announcements.
- Keyboard focus stays visible. Errors identify the field and explain the correction; loading and success states are
  accessible to screen readers. Copy controls confirm successful copying and handle unavailable clipboard access.
- Tests follow [Which tests to keep](../workflow.md#which-tests-to-keep). Review widths, accessibility, composition and
  typography in screenshots.

Product wording: [PRODUCT.md](PRODUCT.md). Code rules: [rules.md](rules.md). Image prompts: [images.md](images.md).

## Interaction and device rules

- Keep the overview landscape and breadcrumb-only desktop page headers.
  - The overview shows no page title at any width: the balance leads it. Its h1 is for screen readers only.
- Each page has one h1. Where the bar names the page, the h1 is for screen readers only.
  - The bar's name is hidden from screen readers, so the name is read once.
  - A record page keeps its own visible h1, the record's name.
- A list's action goes in the bar before search: a plus for New invoice, New link, Add client, Add store and New job.
  - Transactions and Payments put Export there.
  - A record's actions stay with the record, under its name.
  - Tablets and desktop keep these actions in the page.
- While the profiles load, the bar already shows the page's name and its action.
  - With no saved outline, the name waits as a placeholder of its size.
- Filters stay one row, never a grid (see Controls); a segmented control keeps native radio keyboard behavior, a
  select menu the menu's arrow keys.
- Receive walks token, then network: one step at a time, each fading in place, with Back.
  - The title names the token once it is chosen ("Receive USDC"); a step with one choice is skipped.
  - Then Send's chip (token mark, symbol, network) centered over the QR code.
    - Every `QrCode` draws its own frame: white in both themes, with a hairline border. Never put a tile behind it (R-268).
  - Then the address, the network warning and a short note.
    - From small screens the address is whole, with a copy icon. Phones show it short over a full-width Copy address.
- Send (R-213) is one sheet for Send and Transfer, a sibling of Receive. Transfer starts on the owner's other profiles;
  Send also offers Wallet address.
  - Steps: To, Wallet address, What to send, Amount, Summary, Confirm it's you when asked, then the progress.
    - A step with one choice is skipped.
  - The title reads Send or Transfer on the first step and the progress, and names the step otherwise.
  - A Back button sits before the title from the second step on.
  - Wallet address: the title names the field, so its label is for screen readers only.
    - Paste sits inside the field and gives way to Clear once there is text; only the address is set in mono.
    - A whole address that isn't valid, its EIP-55 checksum too, says so at once. Continue waits for a valid one.
  - Amount: a one-line chip with the token's mark, symbol and network, then the amount large and centered, no box,
    with the symbol as a muted suffix (`AmountField bare`).
    - Under it "1.2665 USDC available" (cut to 4 decimals, never rounded up) and a Max button.
    - Then one ruled line: Network fee, "≈ 0.0025 USDC" (D-121). Max leaves room for that fee, and waits until it is read.
  - Summary: the amount large and centered, then a ruled box (plain rows on phones): From, To, Network, Network fee.
    - Total (≈ amount plus fee) follows, since the wallet pays the fee from the same token (R-216, R-225).
    - A fee of 0 reads Free, with no Total.
  - An estimated fee rounds up to 4 decimals and leads with ≈. No "Up to", no "They receive": the amount says it.
  - From and To read the same: the profile name, or "Another wallet" for a pasted address, then the address shortened
    (`0x4edd…81fc`) under it.
    - The full address is in a tooltip (`TruncatedAddress`, `mono={false}`).
  - A first send to an address, or one to a contract, shows a one-line warning and a checkbox; Send stays off until it
    is ticked.
  - The main button is held, not clicked, and names the amount ("Hold to send 25.00 USDC", `HoldButton`).
    - A fill crosses it in 1.2 s; letting go sooner runs it back and sends nothing. Space and Enter hold it too.
    - A screen reader's activate acts at once: it has no press to hold, and it is deliberate.
    - From the hold until signing starts the sheet is locked, except while Confirm it's you waits for a code.
  - With two-step on, the hold shows two-step as the sheet's next step, Confirm it's you, before anything is approved;
    no emailed code follows. Until it is set up (wallet MFA on), Set up two-step verification takes the hold's place.
    - The line under it says what the setup asks for. It waits for no wallet, so "Getting your wallet ready" is not shown.
    - The setup's step is titled "Set up two-step verification", in the sheet and in the export dialog.
  - Confirm it's you comes after the hold, as its own step titled so, when the session needs a fresh sign-in.
    - Back returns to the Summary with no error; holding again asks again.
    - Once the code is confirmed, the send is signed and the progress follows.
  - From signing until the server holds the hash, the sheet is locked: Escape, the backdrop, Close and Back do nothing.
    - Closing would not stop the money, and the server needs the hash to follow it.
    - A hash the server refuses lifts the lock, and so does a server that can't be read: the owner may then leave.
    - A failed hash report alone keeps it, and the report goes again on the next read.
  - Progress: a spinner and Sending, then the drawn check and Sent, or the alert icon and why it failed; then the
    explorer link and Done.
- Fixed navigation and page edges respect safe-area insets; zoom stays enabled and touch text inputs use the base
  font size. Amounts and addresses remain selectable.
- A keyboard skip link moves directly to app content. Focused content clears sticky navigation. Native modal
  dialogs contain scrolling and lock the page behind them; the scrollbar's room stays reserved, so the page never
  shifts sideways when one opens. Close buttons use the shared icon control.
- An open select list keeps the page's scrollbar and width. Until it closes, only that scrollbar scrolls the page.

### Phones

- These rules hold below 640px, through the `phone:` variant in `apps/web/src/app/globals.css`.
  - It works on pages whose layout has `data-app`: the app, sign-in, invite, pay, link, quote and reminder pages.
  - The landing, the docs and an embedded checkout keep their own look.
- The page is one surface, and no line touches the screen's edge.
  - `fw-panel` has no border, ground or corners there. Its rows line up with the page's text.
  - Groups have no gray ground, and rows have no dividers: space holds them apart.
  - Gray fills only what is pressed or typed in: a tile, a quiet button, the search field, a segmented control's track.
  - The pay page and the quote have one outlined card each, for what is to be paid.
- A row uses both of its ends.
  - A record's row leads with a 44px square tile (`fw-row-tile`): its icon or initials.
  - A status always shows: in a row it is its icon and word in color, with no pill.
- A page has one main action, fixed at the foot above the tab bar, or above an open keyboard (`PHONE_ACTION`).
  - The element carries `data-phone-action`, which keeps room for it under the page.
- A record's actions are equal tiles, each icon over its word (`fw-tiles`). The main one is lime, and More is last.
- Menus, selects, date pickers and dialogs all open as bottom sheets.
  - Each has a grip and a title. A drag down, the back gesture, a tap outside or Escape closes it.
  - It stays between the screen's top and the keyboard, also when the browser pans the page. A pinch never moves it.
  - Its answers fill the width, 56px tall, with the main one on top.
  - A picker with a search opens on its list. On touch screens only a tap on the search opens the keyboard.
- A form is the whole screen (`data-phone-flow`), with no app header or tab bar.
  - Its bar (`FlowBar`) has an X, or Back after the first step, then the form's name and "Step 1 of 3".
  - Fields look as they do on a desktop, 44px tall, with the same edge and corners (`radius-field`).
  - Default buttons are 48px tall, and the main action is 56px.
- Long or rare content waits behind a line that opens in place (`Fold`).
- A record's, pay page's and quote's key figure is centered, as large as its characters leave room for (`PHONE_FIGURE`).
  - The balance and Analytics set their figure at the start, over the chart.
- An address to pay or receive on shows short, first 6 and last 4 characters. A tap shows it whole, and Copy takes it whole.
- No page scrolls sideways at 320px.
- While a page or sheet loads it has the loaded one's parts, sizes and places, so nothing jumps when the data arrives.
  - Tiles, folds and the main action each have a placeholder: `fw-tiles`, `FoldSkeleton`, `PhoneActionSkeleton`.
  - A loading form already shows its bar, so it can be closed.
- The top bar's first and last icons line up with the page's text on both sides, as do a form's X and its step.
- Page titles: the top bar names the page. No big title sits under the bar.
  - The name is one line, semibold. It truncates before any icon moves.
  - The overview: the account, the profile's name, then search and the bell. The name opens the profile sheet.
  - A page from the tab bar or More: the account, the name, then search and the bell.
  - A page under another (a record, a settings section): Back and the name in the middle, with no search or bell.
  - Back is a link to the parent page.
  - A record page's bar names its kind (Invoice, Client, Payment details); its content leads with the record.
