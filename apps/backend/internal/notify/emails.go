package notify

import (
	"fmt"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/auth"
	"github.com/forwend/forwend/apps/backend/internal/document"
	"github.com/forwend/forwend/apps/backend/internal/email"
	"github.com/forwend/forwend/apps/backend/internal/invoice"
	"github.com/forwend/forwend/apps/backend/internal/outbox"
	"github.com/forwend/forwend/apps/backend/internal/webhook"
)

func compose(kind, number, amount, network, link, settings string) view {
	v := view{Amount: amount, Button: button{"View invoice", link},
		Details: []row{{Label: "Network", Value: network}},
		Reason:  "You get this email because email is on for this profile.", Settings: settings}
	switch kind {
	case outbox.Paid:
		v.Subject = number + " paid: " + amount
		v.Preheader = "Paid on " + network + "."
		v.Lead = []string{number + " was paid.", "The money is on its way to your wallet."}
	case outbox.Settled:
		v.Subject = number + ": " + amount + " is in your wallet"
		v.Preheader = "Settled on " + network + " and ready to use."
		v.Lead = []string{"The money for " + number + " is in your wallet.", "This is the amount that reached your " +
			"wallet, after any fees. You can see it in your balance now."}
	default: // outbox.Held
		v.Subject = number + ": " + amount + " held for the payer"
		v.Preheader = "Received on " + network + "."
		v.Lead = []string{"Money arrived for " + number + ", but it is held for the payer.", "It does not count " +
			"toward the invoice, so it is not paid to you.", "Forwend support handles any return to the payer. You " +
			"don’t need to do anything."}
		v.Note = "Money is held when it is more than the amount due, or when only part of the amount was paid when " +
			"checkout closed. Money is also held when it arrives after checkout closed or after the invoice was " +
			"canceled, or when it goes to another payment option."
	}
	return v
}

func welcome(app string) view {
	return view{Subject: "Welcome to Forwend", Preheader: "Here’s how to get started.",
		Lead: []string{"Your Forwend account is ready.", "You can create an invoice or a payment request, share its " +
			"pay link, and get paid in stablecoins to your wallet.", "We email you when an invoice is paid, when the " +
			"money reaches your wallet, and when money is held for a payer. You can turn these emails off for each " +
			"profile."},
		Button: button{"Open Forwend", app}, Reason: "You get this email once, because you created a Forwend account."}
}

// CodeMessage is the Confirm it's you email; the api sends it at once, outside the outbox.
func CodeMessage(site Site, code string, ttl time.Duration) (email.Message, error) {
	return message(site, confirm(site.WebURL+"/app", code, ttl))
}

// confirm ends the subject with the code: the browser tests read it there (apps/web/e2e/privy/fake-resend.mjs).
func confirm(app, code string, ttl time.Duration) view {
	return view{Subject: "Your Forwend code: " + code, Preheader: "Use it to confirm it’s you.", Amount: code,
		Lead: []string{"Enter this code in Forwend to confirm it’s you.",
			fmt.Sprintf("It works for %d minutes.", int(ttl.Minutes()))},
		Note: "Didn’t ask for this code? Don’t share it with anyone, and sign out of all devices in Forwend’s " +
			"Settings.",
		Button: button{"Open Forwend", app},
		Reason: "You get this email because someone asked to confirm it’s you in Forwend."}
}

// unchecked follows a typed name in emails only: the PDF is the sender's own document.
const unchecked = "The invoice’s creator typed this name. Forwend doesn’t check it."

// receipt is the payer's one email: nothing else is ever sent to this address.
func receipt(number, amount, network, issuer, sender, tx, pdf string) view {
	v := view{Subject: "Your receipt for " + number, Preheader: amount + " paid on " + network + ".", Amount: amount,
		Lead: []string{"Here is your receipt for " + number + ".", "Your payment is complete. You don’t need to do " +
			"anything else."},
		Details: []row{{Label: "Network", Value: network}}, Button: button{"Download receipt (PDF)", pdf},
		Reason: "You get this email because you asked for a receipt on the payment page. We send nothing else to " +
			"this address."}
	to := issuer
	if to == "" && sender != "" {
		to, v.Note = sender, unchecked
	}
	if to != "" {
		v.Preheader = amount + " paid to " + to + "."
		v.Lead[1] = "Your payment to " + to + " is complete. You don’t need to do anything else."
	}
	if tx != "" {
		v.Details = append(v.Details, row{Label: "Transaction", Value: "View on the block explorer", Href: tx})
	}
	return v
}

func marked(v view, live bool) view {
	if !live {
		v.TestMode = document.TestMode + "."
	}
	return v
}

const payHow = "from a crypto wallet or an exchange. You don’t need a Forwend account."

// sent's network is empty when the client chooses; client is the client's name, for the greeting.
func sent(number, amount, network, issuer, sender, client, due, replyTo, pay, pdf string) view {
	v := view{Subject: "Invoice " + number, Preheader: amount + " to pay online.", Name: client, Amount: amount,
		Lead:   []string{"You have a new invoice: " + number + ".", "You can pay it online " + payHow},
		Button: button{"View and pay", pay}, Link: button{"Download the invoice (PDF)", pdf}, ReplyTo: replyTo,
		Reason: "Someone sent you this invoice through Forwend."}
	from := issuer
	if from == "" && sender != "" {
		from, v.Note = sender, unchecked
	}
	if from != "" {
		v.Subject += " from " + from
		v.Lead[0] = from + " sent you invoice " + number + "."
		v.Reason = from + " sent you this invoice through Forwend."
	}
	if due != "" {
		v.Preheader = amount + ", due " + due + "."
		v.Details = append(v.Details, row{Label: "Due date", Value: due})
	}
	if network == "" {
		network = "You choose on the payment page"
	}
	v.Details = append(v.Details, row{Label: "Network", Value: network})
	if replyTo != "" {
		v.Reason += " Reply to this email to reach them."
	}
	return v
}

// outflow exists because a stolen session can sign through Privy without Forwend's screens.
func outflow(amount, to, network, tx, link string) view {
	v := view{Subject: "Money left your wallet: " + amount,
		Preheader: "Sent on " + network + ", not through Forwend. Was it you?", Amount: amount,
		Button: button{"Open Account and security", link},
		Lead: []string{"Money left your wallet, but not through a send you approved in Forwend.", "Did you move it " +
			"yourself, for example from another wallet app? Then nothing is wrong.", "If you didn’t, sign out of all " +
			"devices now and contact support."},
		Details: []row{{Label: "To", Value: to}, {Label: "Network", Value: network}},
		Reason:  "You get this email because money left one of your Forwend wallets."}
	if tx != "" {
		v.Details = append(v.Details, row{Label: "Transaction", Value: "View on the block explorer", Href: tx})
	}
	return v
}

func waiting(link string) view {
	return view{Subject: "Some payments are waiting to settle", Preheader: "The money is safe and settles as the daily " +
		"limit frees up.", Button: button{"Open Transactions", link},
		Lead: []string{"Some of your payments are waiting to settle.", "In 24 hours you were paid for more invoices " +
			"than Forwend settles to your wallets in one day. The rest wait safely at their receive addresses.", "If " +
			"payments keep coming this fast, contact support, so that no payment waits past its settle deadline."},
		Reason: "You get this email because payments to your profiles are waiting to settle."}
}

func retainerFailed(number, client, due, link string) view {
	return view{Subject: "Repeating invoice not made: " + number, Preheader: "The invoice for " + client + " due " + due +
		" isn’t made yet.", Button: button{"View invoice", link},
		Lead: []string{"We couldn’t make the next repeating invoice for " + client + ".", "We keep trying until the " +
			"due date. After that, we skip that month’s invoice.", "Please check the profile’s tokens and billing " +
			"details, or stop the repeat on the invoice page."},
		Details: []row{{Label: "Repeats", Value: number}, {Label: "Due date", Value: due}},
		Reason:  "You get this email because a repeating invoice of your profile couldn’t be made."}
}

// disabled names only the endpoint's host: its path or query may hold the receiver's own token.
func disabled(host, reason, link string) view {
	why := "We couldn’t deliver events to it for about 3 days."
	if reason == webhook.Gone {
		why = "It answered 410 Gone."
	}
	return view{Subject: "Webhook endpoint turned off: " + host, Preheader: "No events go there until you turn it " +
		"back on.", Button: button{"Open Developers", link},
		Lead: []string{"We turned off your webhook endpoint at " + host + " and stopped sending events to it.", why,
			"Fix the endpoint, then turn it back on in Developers. Events from the time it was off are not sent to it."},
		Reason: "You get this email because a webhook endpoint of your profile was turned off."}
}

var roleNames = map[auth.Role]string{auth.Admin: "Admin", auth.Developer: "Developer", auth.Finance: "Finance"}

func invitation(team, role, replyTo, link string) view {
	return view{Subject: "Join " + team + " on Forwend", Preheader: "Invited as " + role + ".",
		Button: button{"Accept the invite", link}, ReplyTo: replyTo,
		Lead: []string{"You’re invited to join " + team + " on Forwend as " + role + ".", "To accept, sign in to " +
			"Forwend with this email address. The link works once, within 7 days."},
		Reason: "A member of " + team + " invited this address. Not expecting this email? You can ignore it. Nothing " +
			"happens until you accept."}
}

// change's name is the client's, as typed accepting the quote.
func change(issuer, job, title, amount string, days int, name, replyTo, link string) view {
	due := fmt.Sprintf("It is due %d days after the invoice date.", days)
	switch days {
	case 0:
		due = "It is due on the invoice date."
	case 1:
		due = "It is due 1 day after the invoice date."
	}
	return view{Subject: issuer + " proposed a change to " + job, Preheader: "“" + title + "” for " + amount +
		", billed only if you accept.", Name: name, Amount: amount,
		Button: button{"Review the change", link}, ReplyTo: replyTo,
		Lead: []string{issuer + " proposed a change to " + job + ": “" + title + "”.", "You pay for it only if you " +
			"accept it. Its invoice comes when the work is done. " + due},
		Reason: "You get this email because you accepted " + issuer + "’s quote for " + job + " through Forwend. " +
			"Reply to this email to reach them."}
}

// reminder's network is empty when the client chooses; client is the client's name, for the greeting.
func reminder(step, number, left, network, issuer, sender, client, due, replyTo, pay, pdf string) view {
	v := view{Name: client, Amount: left, Button: button{"View and pay", pay},
		Link: button{"Download the invoice (PDF)", pdf}, ReplyTo: replyTo}
	from := issuer
	if from == "" && sender != "" {
		from, v.Note = sender, unchecked
	}
	who, by := number, "The sender"
	if from != "" {
		who, by = number+" from "+from, from
	}
	var is string
	switch step {
	case invoice.ReminderBefore:
		is, v.Preheader = "is due "+due, left+" left to pay by "+due+"."
		v.Lead = []string{"A reminder: " + who + " is due on " + due + ".", "This is what is left to pay. You can " +
			"pay it online " + payHow}
	case invoice.ReminderDue:
		is, v.Preheader = "is due today", left+" left to pay today."
		v.Lead = []string{"A reminder: " + who + " is due today.", "This is what is left to pay. You can pay it " +
			"online " + payHow}
		v.Details = []row{{Label: "Due date", Value: due}}
	default: // invoice.ReminderAfter
		is, v.Preheader = "is overdue", left+" left to pay. It was due "+due+"."
		v.Lead = []string{who + " is overdue.", "This is what is left to pay. Please " +
			"pay it online as soon as you can, " + payHow}
		v.Details = []row{{Label: "Due date", Value: due}}
	}
	v.Subject = "Reminder: " + who + " " + is
	if network == "" {
		network = "You choose on the payment page"
	}
	v.Details = append(v.Details, row{Label: "Network", Value: network})
	v.Reason = by + " turned on payment reminders for this invoice. You get at most 3, and none after it’s paid."
	if replyTo != "" {
		v.Reason += " Reply to this email to reach them."
	}
	return v
}
