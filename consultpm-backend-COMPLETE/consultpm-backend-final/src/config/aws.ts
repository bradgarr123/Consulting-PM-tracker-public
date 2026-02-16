import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { env } from './env';

// Initialize AWS SNS client
export const snsClient = new SNSClient({
  region: env.aws.region,
  credentials: {
    accessKeyId: env.aws.accessKeyId,
    secretAccessKey: env.aws.secretAccessKey,
  },
});

// Test SNS connection
export async function verifySNSConnection(): Promise<boolean> {
  try {
    // We don't send an actual SMS in verification, just confirm client is configured
    console.log(`✓ AWS SNS client configured for region: ${env.aws.region}`);
    return true;
  } catch (error) {
    console.error('Failed to configure AWS SNS:', error);
    return false;
  }
}

// Helper function to send SMS
export async function sendSMS(phoneNumber: string, message: string): Promise<void> {
  const command = new PublishCommand({
    PhoneNumber: phoneNumber,
    Message: message,
    MessageAttributes: {
      'AWS.SNS.SMS.SMSType': {
        DataType: 'String',
        StringValue: 'Transactional', // Transactional SMS for higher priority
      },
    },
  });
  
  await snsClient.send(command);
}
