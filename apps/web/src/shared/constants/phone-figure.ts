/** A page's key figure on a phone: as large as its characters (`--chars`, set by BigAmount) leave room for. */
export const PHONE_FIGURE =
  "phone:text-[length:clamp(1.75rem,(100vw_-_7rem)/(var(--chars)*0.54),3.75rem)] phone:leading-none phone:[&_.text-unit]:text-base phone:[&_.text-unit]:tracking-normal";

/** The same figure while it loads, as tall as one of eight characters. */
export const PHONE_FIGURE_SKELETON = "phone:h-[clamp(1.75rem,(100vw_-_7rem)/4.32,3.75rem)]";

/** The field a form is about, typed as large as the figure it becomes. */
export const PHONE_AMOUNT_FIELD =
  "phone:[&_input]:h-22 phone:[&_input]:text-center phone:[&_input]:text-4xl phone:[&_input]:font-medium phone:[&_input]:tracking-tight";
