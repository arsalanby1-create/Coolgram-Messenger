import { getApps, initializeApp } from 'firebase/app';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FirebaseAuthModule from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { FirestoreErrorInfo, OperationType } from '../types/messenger';

export const FIREBASE_CONFIG = {
  projectId: 'midyear-carrier-0q7xb',
  appId: '1:261271291325:web:855aa67f07039210d4bed4',
  apiKey: 'AIzaSyBdZJgM_6DlZBQjCOiqElNrIrI9XwrumrY',
  authDomain: 'midyear-carrier-0q7xb.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-8c590dca-b966-4e9e-8564-1d03cab2bd14',
  storageBucket: 'midyear-carrier-0q7xb.firebasestorage.app',
  messagingSenderId: '261271291325',
  oAuthClientId: '261271291325-b951somilc6e4uknh8rum7mnp6tqncvt.apps.googleusercontent.com',
};

export const BOOTSTRAPPED_ADMIN_EMAIL = 'badcooling66@gmail.com';

const app = getApps().length === 0 ? initializeApp(FIREBASE_CONFIG) : getApps()[0];

export const db = getFirestore(app, FIREBASE_CONFIG.firestoreDatabaseId);

let authInstance: FirebaseAuthModule.Auth;
try {
  const getReactNativePersistence = (
    FirebaseAuthModule as unknown as {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuthModule.Persistence;
    }
  ).getReactNativePersistence;

  if (typeof getReactNativePersistence === 'function') {
    authInstance = FirebaseAuthModule.initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } else {
    authInstance = FirebaseAuthModule.getAuth(app);
  }
} catch {
  authInstance = FirebaseAuthModule.getAuth(app);
}

export const auth = authInstance;

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
