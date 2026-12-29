import { BILLING_LIMITS } from "@/features/profiles/constants/billing-details";
import { PROFILE_KINDS, PROFILE_NAME_MAX } from "@/features/profiles/constants/profile";
import { EMAIL_COPY } from "@/shared/constants/email-copy";

export const PROFILES_COPY = {
  newProfile: "New profile",
  profiles: "Profiles",
  switchProfile: "Switch profile",
} as const;

export const NEW_PROFILE_COPY = {
  title: "Add a profile",
  kindLegend: "What is it for?",
  kinds: {
    [PROFILE_KINDS.freelancer]: {
      hint: "Invoice clients for your work.",
      includes: ["Invoices and quotes", "Clients and reminders", "Your details on every invoice"],
      placeholder: "Mara Ilić Design",
    },
    [PROFILE_KINDS.merchant]: {
      hint: "Take payments from customers.",
      includes: ["Payment links and checkout", "Stores and API keys", "A team with roles"],
      placeholder: "Studio North",
    },
  },
  nameLabel: "Name (optional)",
  create: "Create profile",
  cancel: "Cancel",
  count: (owned: number, max: number) => `${owned} of ${max} profiles`,
  listTitle: "In your profile list",
  newBadge: "New",
  gets: ["Its own wallet address", "Its own balances and clients", "You add billing details next"],
  errors: {
    name: `Use at most ${PROFILE_NAME_MAX} characters, with no hidden characters. The name can't be Forwend.`,
    cap: "You have the most profiles an account can have.",
    failed: "We could not create the profile. Try again.",
  },
} as const;

export const BILLING_DETAILS_COPY = {
  title: "Billing details",
  needed: {
    title: "Add your billing details first",
    action: "Add billing details",
    ask: "Ask the owner or an Admin to add them.",
  },
  saved: "Billing details saved",
  contactGroup: "Contact",
  addressGroup: "Address and tax",
  name: "Name or business name",
  businessName: "Business name",
  address: "Address",
  country: "Country",
  countryPlaceholder: "Choose a country",
  searchCountries: "Search countries",
  taxId: "Tax ID (optional)",
  email: "Contact email",
  save: "Save details",
  cancel: "Cancel",
  loadFailed: "We could not load your billing details.",
  errors: {
    required: "Fill in this field.",
    country: "Choose a country.",
    email: EMAIL_COPY.invalid,
    failed: "We could not save your billing details. Check them and try again.",
    invalid: {
      name: `Use at most ${BILLING_LIMITS.name} characters, with no hidden characters. The name can't be Forwend.`,
      address: `Use at most ${BILLING_LIMITS.address} characters, with no hidden characters.`,
      country: "Choose a country.",
      taxId: `Use at most ${BILLING_LIMITS.taxId} characters, with no hidden characters.`,
      email: EMAIL_COPY.invalid,
    },
  },
} as const;

export const TOKENS_COPY = {
  title: "Accepted assets",
  lastOn: "One stays on, so this profile can still be paid.",
  loadFailed: "We could not load the accepted assets.",
  saveFailed: "We could not save this setting. Try again.",
  saved: "Changes saved",
  crossChain: "Accept other tokens",
  crossChainHint:
    "On live invoices, payers can use a token on another chain. You get USDC on Base.",
} as const;

export const FEES_COPY = {
  title: "Who pays the network fee",
  legend: "Who pays the network fee",
  owner: "You",
  ownerHint: "Taken from what you receive.",
  client: "Your client",
  clientHint: "Added to the price. You receive it all.",
  ownersOnly: "Only the owner or an Admin can change it.",
  saved: "Network fee setting saved",
  saveFailed: "We could not save who pays the fees. Try again.",
} as const;

export const DEVELOPER_MODE_COPY = {
  title: "Developer mode",
  toggle: "Developer mode",
  on: "Test networks with free test tokens",
  off: "Live networks and real money",
  ownersOnly: "Only the owner or an Admin can change it.",
  saveFailed: "We could not change the mode. Try again.",
  noLive: "No live network is switched on yet, so this profile stays in Developer mode.",
  saved: (on: boolean) => (on ? "Developer mode on" : "Developer mode off"),
  badge: "Test mode",
  badgeHint: "Test networks only. Tokens here have no value.",
} as const;

export const RECORD_MISSING_COPY = {
  nouns: {
    invoices: "invoice",
    payments: "payment",
    links: "payment link",
    jobs: "job",
    clients: "client",
    stores: "store",
  },
  request: "request",
  // livemode is null when the mode is not what hides the record.
  inProfile: (noun: string, name: string | null, livemode: boolean | null) =>
    `This ${livemode === null ? "" : livemode ? "live " : "test "}${noun} is in ${name ?? "your personal profile"}`,
  inMode: (noun: string, livemode: boolean | null) =>
    `This is a ${livemode ? "live" : "test"} ${noun}`,
  modeHint: (livemode: boolean) =>
    livemode ? "It shows only with Developer mode off." : "It shows only in Developer mode.",
  open: (elsewhere: boolean, livemode: boolean | null) => {
    if (livemode === null) return "Switch profile";
    const mode = `turn ${livemode ? "off" : "on"} Developer mode`;
    return elsewhere ? `Switch and ${mode}` : `T${mode.slice(1)}`;
  },
  missing: (noun: string) => `This ${noun} isn't here`,
  missingHint: "The link may be wrong, or belong to another account.",
  back: (noun: string) => `Back to ${noun}s`,
  failed: (noun: string) => `We could not load this ${noun}.`,
} as const;

export const NOTIFICATIONS_COPY = {
  title: "Notifications",
  note: "When an invoice is paid or has money held.",
  toggle: "Payment emails",
  to: (address: string) => `To ${address}`,
  noAddress: "Your account has no email. Sign in with email or Google to get these.",
  loadFailed: "We could not load this setting.",
  saveFailed: "We could not save this setting. Try again.",
  saved: (on: boolean) => (on ? "Payment emails on" : "Payment emails off"),
} as const;
