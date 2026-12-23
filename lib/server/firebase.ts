import 'server-only'
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type AppOptions,
} from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { CloudStorageBlobs, FirestoreBlobs, FirestoreStore } from '../store/firestore.ts'
import { checkClaims } from './claims.ts'
import type { AppConfig } from './config.ts'
import type { AppContext } from './context.ts'
import { AppError, unauthenticated, unavailable } from './errors.ts'

type Env = Record<string, string | undefined>

/** Nhận JSON nguyên văn hoặc base64, vì một số ô nhập secret làm hỏng ký tự xuống dòng. */
function parseServiceAccount(raw: string) {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  try {
    const json = JSON.parse(text) as Record<string, string>
    if (!json.client_email || !json.private_key) throw new Error('thiếu trường')
    return {
      projectId: json.project_id,
      clientEmail: json.client_email,
      privateKey: json.private_key.replace(/\\n/g, '\n'),
    }
  } catch {
    throw new AppError(503, 'CONFIG_MISSING', 'Ứng dụng chưa được cấu hình xong.', {
      details: {
        missing: [],
        problems: ['FIREBASE_SERVICE_ACCOUNT không phải file JSON hợp lệ của Firebase.'],
      },
    })
  }
}

export function openFirebaseApp(projectId: string, bucket: string | null, env: Env): App {
  const existing = getApps()[0]
  if (existing) return existing
  const options: AppOptions = { projectId }
  if (bucket) options.storageBucket = bucket
  const secret = env.FIREBASE_SERVICE_ACCOUNT?.trim()
  if (secret) options.credential = cert(parseServiceAccount(secret))
  else if (!env.FIRESTORE_EMULATOR_HOST) options.credential = applicationDefault()
  return initializeApp(options)
}

export function openStores(app: App, bucket: string | null) {
  const db = getFirestore(app)
  return {
    store: new FirestoreStore(db),
    blobs: bucket
      ? new CloudStorageBlobs(getStorage(app).bucket(bucket))
      : new FirestoreBlobs(db),
  }
}

export function createFirebaseParts(
  config: AppConfig,
  env: Env,
): Pick<AppContext, 'store' | 'blobs' | 'auth'> {
  const app = openFirebaseApp(config.firebase.projectId, config.storageBucket, env)
  const auth = getAuth(app)
  return {
    ...openStores(app, config.storageBucket),
    auth: {
      async verify(token) {
        const decoded = await auth.verifyIdToken(token).catch((error: { code?: string }) => {
          // Lỗi mạng khi tải khóa công khai của Google thì cho thử lại, còn lại là token hỏng.
          if (error.code === 'auth/internal-error' || error.code === 'app/network-error')
            throw unavailable()
          throw unauthenticated()
        })
        return checkClaims(decoded)
      },
    },
  }
}
