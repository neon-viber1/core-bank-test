import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const DEMO_EMAIL = 'demo.customer@corebank.test';
export const RAY_EMAIL = 'ray.penber@corebank.test';
export const DEMO_CODE = '246810';
export const CONTROL_URL = 'http://127.0.0.1:4174';

export async function reset(request: APIRequestContext): Promise<void> {
  const response = await request.post(`${CONTROL_URL}/api/test/reset`);
  expect(response.ok()).toBeTruthy();
}

export async function loginByApi(request: APIRequestContext, email = DEMO_EMAIL): Promise<string> {
  const codeResponse = await request.post('/api/auth/code', { data: { email } });
  expect(codeResponse.ok()).toBeTruthy();
  const { code } = await codeResponse.json() as { code: string };
  const loginResponse = await request.post('/api/login', { data: { email, code } });
  expect(loginResponse.ok()).toBeTruthy();
  return (await loginResponse.json() as { sessionId: string }).sessionId;
}

export async function loginByUi(page: Page, email = DEMO_EMAIL): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Core Bank' })).toBeVisible();
  await page.getByLabel('Demo account').selectOption(email);
  await page.getByRole('button', { name: /sign in securely/i }).click();
  await expect(page.getByRole('heading', { name: /good afternoon/i })).toBeVisible();
}

export async function signedPost(request: APIRequestContext, sessionId: string, path: string, data: unknown) {
  return request.post(path, { data, headers: { 'x-session-id': sessionId } });
}

export async function signedGet(request: APIRequestContext, sessionId: string, path: string) {
  return request.get(path, { headers: { 'x-session-id': sessionId } });
}
