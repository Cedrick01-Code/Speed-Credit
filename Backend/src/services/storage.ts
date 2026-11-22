import { config } from '../config.js'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { ApiError } from '../http.js'

export type StorageProvider = 'local' | 's3'

export interface StorageDriver {
  save(file: { buffer: Buffer; originalName: string; mimeType: string }): Promise<{ key: string; url: string }>
  get(key: string): Promise<{ stream: fs.ReadStream; mimeType: string; fileName: string } | null>
  delete(key: string): Promise<void>
  getSignedUrl(key: string, expiresInSeconds?: number): Promise<string>
}

function generateKey(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase()
  return `${crypto.randomUUID()}${ext}`
}

export class LocalStorageDriver implements StorageDriver {
  private uploadDir: string

  constructor(uploadDir?: string) {
    this.uploadDir = path.resolve(uploadDir ?? config.uploadDir)
    fs.mkdirSync(this.uploadDir, { recursive: true })
  }

  async save(file: { buffer: Buffer; originalName: string; mimeType: string }): Promise<{ key: string; url: string }> {
    const key = generateKey(file.originalName)
    const filePath = path.join(this.uploadDir, key)
    await fs.promises.writeFile(filePath, file.buffer)
    return { key, url: `/api/v1/client/payment-evidence/file/${key}` }
  }

  async get(key: string): Promise<{ stream: fs.ReadStream; mimeType: string; fileName: string } | null> {
    const safeName = path.basename(key)
    const filePath = path.join(this.uploadDir, safeName)
    if (!fs.existsSync(filePath)) return null

    const record = await this.getMetadata(safeName)
    return {
      stream: fs.createReadStream(filePath),
      mimeType: record?.mimeType ?? 'application/octet-stream',
      fileName: record?.fileName ?? safeName,
    }
  }

  async delete(key: string): Promise<void> {
    const safeName = path.basename(key)
    const filePath = path.join(this.uploadDir, safeName)
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath)
    }
  }

  async getSignedUrl(key: string, _expiresInSeconds?: number): Promise<string> {
    return `/api/v1/client/payment-evidence/file/${key}`
  }

  private async getMetadata(key: string): Promise<{ mimeType: string; fileName: string } | null> {
    const metaPath = path.join(this.uploadDir, `${key}.meta.json`)
    if (!fs.existsSync(metaPath)) return null
    try {
      const content = await fs.promises.readFile(metaPath, 'utf-8')
      return JSON.parse(content)
    } catch {
      return null
    }
  }

  async saveMetadata(key: string, meta: { mimeType: string; fileName: string }): Promise<void> {
    const metaPath = path.join(this.uploadDir, `${key}.meta.json`)
    await fs.promises.writeFile(metaPath, JSON.stringify(meta))
  }
}

let s3Driver: S3StorageDriver | null = null

export class S3StorageDriver implements StorageDriver {
  private bucket: string
  private region: string
  private endpoint?: string
  private accessKeyId: string
  private secretAccessKey: string

  constructor() {
    this.bucket = process.env.S3_BUCKET ?? ''
    this.region = process.env.S3_REGION ?? 'us-east-1'
    this.endpoint = process.env.S3_ENDPOINT
    this.accessKeyId = process.env.S3_ACCESS_KEY_ID ?? ''
    this.secretAccessKey = process.env.S3_SECRET_ACCESS_KEY ?? ''

    if (!this.bucket || !this.accessKeyId || !this.secretAccessKey) {
      throw new Error('S3 configuration incomplete: S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY required')
    }
  }

  private getClient() {
    const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3')
    const { getSignedUrl } = require('@aws-sdk/s3-request-presigner')

    return {
      client: new S3Client({
        region: this.region,
        endpoint: this.endpoint,
        credentials: {
          accessKeyId: this.accessKeyId,
          secretAccessKey: this.secretAccessKey,
        },
      }),
      commands: { PutObjectCommand, GetObjectCommand, DeleteObjectCommand },
      getSignedUrl,
    }
  }

  async save(file: { buffer: Buffer; originalName: string; mimeType: string }): Promise<{ key: string; url: string }> {
    const { client, commands } = this.getClient()
    const key = generateKey(file.originalName)

    await client.send(
      new commands.PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimeType,
      })
    )

    return { key, url: `s3://${this.bucket}/${key}` }
  }

  async get(key: string): Promise<{ stream: fs.ReadStream; mimeType: string; fileName: string } | null> {
    const { client, commands } = this.getClient()
    try {
      const response = await client.send(
        new commands.GetObjectCommand({ Bucket: this.bucket, Key: key })
      )
      return {
        stream: response.Body as fs.ReadStream,
        mimeType: response.ContentType ?? 'application/octet-stream',
        fileName: key,
      }
    } catch (error: any) {
      if (error.name === 'NoSuchKey') return null
      throw error
    }
  }

  async delete(key: string): Promise<void> {
    const { client, commands } = this.getClient()
    await client.send(new commands.DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
  }

  async getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const { client, commands, getSignedUrl } = this.getClient()
    const command = new commands.GetObjectCommand({ Bucket: this.bucket, Key: key })
    return getSignedUrl(client, command, { expiresIn: expiresInSeconds })
  }
}

function createDriver(): StorageDriver {
  const provider = (config.providers.fileStorage as StorageProvider) ?? 'local'
  if (provider === 's3') {
    if (!s3Driver) s3Driver = new S3StorageDriver()
    return s3Driver
  }
  return new LocalStorageDriver()
}

export const storage = createDriver()

export async function saveFile(file: { buffer: Buffer; originalName: string; mimeType: string }): Promise<{ key: string; url: string }> {
  return storage.save(file)
}

export async function getFile(key: string): Promise<{ stream: fs.ReadStream; mimeType: string; fileName: string } | null> {
  return storage.get(key)
}

export async function deleteFile(key: string): Promise<void> {
  return storage.delete(key)
}

export async function getFileUrl(key: string, expiresInSeconds?: number): Promise<string> {
  return storage.getSignedUrl(key, expiresInSeconds)
}

export function setStorageDriver(driver: StorageDriver): void {
  Object.assign(storage, driver)
}