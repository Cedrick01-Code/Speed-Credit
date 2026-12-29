import { beforeEach, describe, it, expect, vi } from 'vitest'
import request from 'supertest'

// Keep API-surface tests independent from a running database. These tests
// exercise HTTP routing and validation; database integration is covered by
// the dedicated integration test suite.
vi.mock('./prisma.js', () => ({
  prisma: {
    ipAccessRule: { findMany: vi.fn().mockResolvedValue([]) },
    securityPolicy: {
      upsert: vi.fn().mockResolvedValue({
        id: 'GLOBAL_POLICY',
        allowedUploadMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/gif', 'image/webp'],
        passwordMinLength: 8,
        passwordRequireSpecialChar: false,
        allowedCountries: [],
        enforceAdminIpAllowlist: false,
        pwaOfflineTokenMaxHours: 24,
      }),
      update: vi.fn(),
    },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    securityEvent: { create: vi.fn().mockResolvedValue({}) },
    user: { findFirst: vi.fn().mockResolvedValue(null) },
    $use: vi.fn(),
  },
}))

import { createApp } from './app.js'

const app = createApp()

describe('API surface', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('answers the health check', async () => {
    const response = await request(app).get('/health')
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('ok')
  })

  it('has no unauthenticated route left on the API', async () => {
    for (const path of ['/api/v1/clients', '/api/v1/loans', '/api/v1/payments', '/api/v1/reports/portfolio']) {
      const response = await request(app).get(path)
      expect([401, 404]).toContain(response.status)
    }
  })

  it('refuses to sign in without credentials', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({})
    expect(response.status).toBe(400)
  })
})
