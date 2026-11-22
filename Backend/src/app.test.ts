import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from './app.js'

const app = createApp()

describe('API surface', () => {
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
