import { EmailClient } from '@azure/communication-email'

export type SendLoginCode = (email: string, code: string) => Promise<void>

// The only file that knows which email provider we use (ACS Email retires in 2028).
export function createEmailSender(settings: { connectionString: string; sender: string } | null): SendLoginCode {
  if (!settings) {
    return async (email, code) => console.log(`\n  Login code for ${email}: ${code}   (email is not set up, so it is shown here)\n`)
  }
  const client = new EmailClient(settings.connectionString)
  return async (email, code) => {
    // Resolves once Azure accepts the message; we don't wait for delivery
    await client.beginSend({
      senderAddress: settings.sender,
      recipients: { to: [{ address: email }] },
      content: {
        subject: `Your CourseIQ code: ${code}`,
        plainText: `Your CourseIQ login code is ${code}\n\nIt works once and expires in 10 minutes. If you didn't ask for it, ignore this email.`,
        html: `<p>Your CourseIQ login code is</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>It works once and expires in 10 minutes. If you didn't ask for it, ignore this email.</p>`,
      },
    })
  }
}
