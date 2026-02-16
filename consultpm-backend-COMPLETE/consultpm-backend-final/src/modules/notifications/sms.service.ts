import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { logger } from '../../utils/logger';

/**
 * SMS Service using AWS SNS
 */
export class SmsService {
  private client: SNSClient;

  constructor() {
    this.client = new SNSClient({
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });
  }

  /**
   * Send SMS
   */
  async send(params: {
    to: string;
    message: string;
  }): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      // Format phone number (must be E.164 format: +1234567890)
      const phoneNumber = this.formatPhoneNumber(params.to);

      const command = new PublishCommand({
        PhoneNumber: phoneNumber,
        Message: params.message,
      });

      const response = await this.client.send(command);

      logger.info(`SMS sent to ${phoneNumber}: ${params.message.substring(0, 50)}...`);

      return {
        success: true,
        messageId: response.MessageId,
      };
    } catch (error: any) {
      logger.error('SMS send failed:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Format phone number to E.164 format
   */
  private formatPhoneNumber(phone: string): string {
    // Remove all non-numeric characters
    let cleaned = phone.replace(/\D/g, '');

    // Add + if not present
    if (!cleaned.startsWith('+')) {
      // If 10 digits, assume US (+1)
      if (cleaned.length === 10) {
        cleaned = '+1' + cleaned;
      } else if (cleaned.length === 11 && cleaned.startsWith('1')) {
        cleaned = '+' + cleaned;
      } else {
        cleaned = '+' + cleaned;
      }
    } else {
      cleaned = '+' + cleaned.substring(1);
    }

    return cleaned;
  }

  /**
   * Send bulk SMS
   */
  async sendBulk(messages: Array<{
    to: string;
    message: string;
  }>): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;

    for (const msg of messages) {
      const result = await this.send(msg);
      if (result.success) {
        sent++;
      } else {
        failed++;
      }
      
      // Small delay to avoid rate limits
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return { sent, failed };
  }
}

export const smsService = new SmsService();
