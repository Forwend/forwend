// Bracketed values wait on Q-20; fill them, and have a lawyer read both texts, before launch.
export const COMPANY = {
  name: "[Company legal name]",
  address: "[Registered address]",
  email: "[legal@forwend.com]",
  privacyEmail: "[privacy@forwend.com]",
  law: "[the laws of the company's country]",
  courts: "[the courts of the company's city]",
  host: "[Hosting provider]",
  copyrightAgent: {
    name: "[Designated agent name]",
    address: "[Agent postal address]",
    phone: "[Agent phone number]",
    email: "[copyright@forwend.com]",
  },
} as const;

export const LEGAL_UPDATED = "December 17, 2026";
