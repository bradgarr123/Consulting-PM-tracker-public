import { Storage } from '@google-cloud/storage';
import { env } from './env';

// Initialize Google Cloud Storage client
export const gcsStorage = new Storage({
  projectId: env.google.projectId,
  credentials: {
    client_email: env.google.serviceAccountEmail,
    private_key: env.google.privateKey,
  },
});

// Get the documents bucket
export const documentsBucket = gcsStorage.bucket(env.google.gcsBucketName);

// Verify bucket exists and is accessible
export async function verifyGCSConnection(): Promise<boolean> {
  try {
    const [exists] = await documentsBucket.exists();
    if (!exists) {
      console.error(`GCS bucket ${env.google.gcsBucketName} does not exist`);
      return false;
    }
    
    // Check if versioning is enabled
    const [metadata] = await documentsBucket.getMetadata();
    if (!metadata.versioning || !metadata.versioning.enabled) {
      console.warn(`Warning: Versioning is not enabled on bucket ${env.google.gcsBucketName}`);
      console.warn('Run: gsutil versioning set on gs://${bucketName}');
    }
    
    console.log(`✓ Connected to GCS bucket: ${env.google.gcsBucketName}`);
    return true;
  } catch (error) {
    console.error('Failed to connect to GCS:', error);
    return false;
  }
}
