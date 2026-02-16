import { logger } from '../../utils/logger';

/**
 * Email Service
 * Supports SendGrid and AWS SES (configure via env)
 */
export class EmailService {
  private provider: 'sendgrid' | 'ses';

  constructor() {
    this.provider = process.env.EMAIL_PROVIDER === 'ses' ? 'ses' : 'sendgrid';
  }

  /**
   * Send email
   */
  async send(params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      if (this.provider === 'sendgrid') {
        return await this.sendWithSendGrid(params);
      } else {
        return await this.sendWithSES(params);
      }
    } catch (error: any) {
      logger.error('Email send failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Send with SendGrid
   */
  private async sendWithSendGrid(params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<{ success: boolean; messageId?: string }> {
    const sgMail = require('@sendgrid/mail');
    sgMail.setApiKey(process.env.SENDGRID_API_KEY);

    const msg = {
      to: params.to,
      from: process.env.EMAIL_FROM || 'noreply@consultpm.com',
      subject: params.subject,
      text: params.text,
      html: params.html || params.text,
    };

    const [response] = await sgMail.send(msg);
    
    logger.info(`Email sent via SendGrid to ${params.to}: ${params.subject}`);
    
    return {
      success: true,
      messageId: response.headers['x-message-id'],
    };
  }

  /**
   * Send with AWS SES
   */
  private async sendWithSES(params: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<{ success: boolean; messageId?: string }> {
    const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
    
    const client = new SESClient({
      region: process.env.AWS_SES_REGION || process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });

    const command = new SendEmailCommand({
      Source: process.env.EMAIL_FROM || 'noreply@consultpm.com',
      Destination: { ToAddresses: [params.to] },
      Message: {
        Subject: { Data: params.subject },
        Body: {
          Text: { Data: params.text },
          Html: params.html ? { Data: params.html } : undefined,
        },
      },
    });

    const response = await client.send(command);
    
    logger.info(`Email sent via SES to ${params.to}: ${params.subject}`);
    
    return {
      success: true,
      messageId: response.MessageId,
    };
  }

  /**
   * Send bulk emails
   */
  async sendBulk(emails: Array<{
    to: string;
    subject: string;
    text: string;
    html?: string;
  }>): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    for (const email of emails) {
      const result = await this.send(email);
      if (result.success) {
        sent++;
      } else {
        failed++;
      }
    }

    return { sent, failed };
  }
}

export const emailService = new EmailService();
