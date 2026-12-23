/**
 * A row of buttons as a phone's main action: fixed over the tab bar, or over the keyboard while it is open. The element
 * also needs `data-phone-action`, which makes room for it on the page. Its first button fills the row.
 */
export const PHONE_ACTION =
  "phone:fixed phone:inset-x-0 phone:bottom-[max(var(--fw-phone-foot),var(--fw-keyboard,0px))] phone:z-[calc(var(--fw-z-nav)-1)] phone:flex phone:flex-row phone:gap-2.5 phone:border-0 phone:rounded-none phone:bg-bg phone:fw-fade-up phone:py-2.5 phone:fw-safe-x phone:[&>:is(a,button)]:h-14 phone:[&>:is(a,button)]:text-base phone:[&>:is(a,button):first-child]:flex-1";
