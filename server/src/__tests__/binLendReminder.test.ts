import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../index.js';
import { isReminderDue } from '../lib/seasonReminder.js';
import { createTestArea, createTestBin, createTestLocation, createTestUser } from './helpers.js';

let app: Express;
beforeEach(() => {
  app = createApp();
});
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const { token } = await createTestUser(app);
  const loc = await createTestLocation(app, token, 'Home');
  const bin = await createTestBin(app, token, loc.id, { name: 'TEST-Box-Home' });
  await request(app).post(`/api/bins/${bin.id}/items`).set(auth(token)).send({ items: [{ name: 'Plates' }] });
  return { token, loc, bin };
}
const pastDate = () => new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
const futureDate = () => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);

describe('lending a bin to a person', () => {
  it('marks it Out with who, when and back-by, and returning clears it with history', async () => {
    const { token, loc, bin } = await setup();
    const lent = await request(app).post(`/api/bins/${bin.id}/lend`).set(auth(token)).send({ to: 'Sam', backBy: futureDate() });
    expect(lent.status).toBe(200);
    expect(lent.body).toMatchObject({ checked_out_to: 'Sam', checked_out_back_by: futureDate() });
    expect(lent.body.checked_out_at).toBeTruthy();
    expect(lent.body.checked_out_by_name).toBeTruthy();
    expect(lent.body.items).toHaveLength(1); // LB-5: the items stay in the bin

    const list = (await request(app).get(`/api/bins/lent?location_id=${loc.id}`).set(auth(token))).body;
    expect(list.results.map((b: any) => b.name)).toEqual(['TEST-Box-Home']);
    expect(list.results[0].overdue).toBe(false);

    expect((await request(app).post(`/api/bins/${bin.id}/lend`).set(auth(token)).send({ to: 'Kim' })).status).toBe(409);

    const back = await request(app).post(`/api/bins/${bin.id}/return-lent`).set(auth(token));
    expect(back.body.checked_out_to).toBeNull();
    expect((await request(app).get(`/api/bins/lent?location_id=${loc.id}`).set(auth(token))).body.count).toBe(0);

    const events = (await request(app).get(`/api/bins/${bin.id}/events`).set(auth(token))).body.results;
    const lentEvents = events.filter((e: any) => e.action === 'bin_lent' || e.action === 'bin_returned');
    expect(lentEvents.map((e: any) => e.action).sort()).toEqual(['bin_lent', 'bin_returned']);
    expect(lentEvents[0].user_name).toBeTruthy();
    expect(lentEvents[0].created_at).toBeTruthy();
    expect((await request(app).post(`/api/bins/${bin.id}/return-lent`).set(auth(token))).status).toBe(422);
  });

  it('marks a bin overdue when the back-by date has passed', async () => {
    const { token, loc, bin } = await setup();
    await request(app).post(`/api/bins/${bin.id}/lend`).set(auth(token)).send({ to: 'Sam', backBy: pastDate() });
    const list = (await request(app).get(`/api/bins/lent?location_id=${loc.id}`).set(auth(token))).body;
    expect(list.results[0].overdue).toBe(true);
  });

  it('needs a name and keeps existing bins not lent', async () => {
    const { token, bin } = await setup();
    expect((await request(app).post(`/api/bins/${bin.id}/lend`).set(auth(token)).send({ to: '  ' })).status).toBe(422);
    expect((await request(app).get(`/api/bins/${bin.id}`).set(auth(token))).body.checked_out_to).toBeNull();
  });
});

describe('season reminders', () => {
  it('sets, changes and clears a reminder', async () => {
    const { token, loc, bin } = await setup();
    const living = await createTestArea(app, token, loc.id, 'Living room');
    const set = await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token))
      .send({ message: 'Move in November', month: 11, targetLocationId: loc.id, targetAreaId: living.id });
    expect(set.status).toBe(200);
    expect(JSON.parse(set.body.season_reminder)).toMatchObject({ message: 'Move in November', month: 11, day: 1, targetAreaId: living.id });

    const changed = await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token))
      .send({ message: 'Move in December', month: 12, targetLocationId: loc.id });
    expect(JSON.parse(changed.body.season_reminder).month).toBe(12);

    const cleared = await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token)).send({ clear: true });
    expect(cleared.body.season_reminder).toBeNull();
    expect((await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token)).send({ message: '', month: 13, targetLocationId: loc.id })).status).toBe(422);
  });

  it('lists a reminder on the dashboard when due, until it is cleared or the bin is there', async () => {
    const { token, loc, bin } = await setup();
    const living = await createTestArea(app, token, loc.id, 'Living room');
    const month = new Date().getUTCMonth() + 1;
    const reminders = async () => (await request(app).get(`/api/bins/reminders?location_id=${loc.id}`).set(auth(token))).body;

    await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token))
      .send({ message: 'Christmas to the living room', month, day: 1, targetLocationId: loc.id, targetAreaId: living.id });
    let due = await reminders();
    expect(due.results[0]).toMatchObject({ name: 'TEST-Box-Home', target_area_name: 'Living room' });

    // The one-tap Move is a temporary move; afterwards nothing is due any more
    const moved = await request(app).post(`/api/bins/${bin.id}/move`).set(auth(token)).send({ locationId: loc.id, areaId: living.id, mode: 'temporary' });
    expect(moved.status).toBe(200);
    expect((await reminders()).count).toBe(0);

    await request(app).post(`/api/bins/${bin.id}/move`).set(auth(token)).send({ mode: 'home' });
    expect((await reminders()).count).toBe(1);
    await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token)).send({ clear: true });
    due = await reminders();
    expect(due.count).toBe(0);
  });

  it('is not due outside its window', async () => {
    const { token, loc, bin } = await setup();
    const other = ((new Date().getUTCMonth() + 6) % 12) + 1;
    await request(app).put(`/api/bins/${bin.id}/season-reminder`).set(auth(token)).send({ message: 'Later', month: other, targetLocationId: loc.id });
    expect((await request(app).get(`/api/bins/reminders?location_id=${loc.id}`).set(auth(token))).body.count).toBe(0);
  });
});

describe('isReminderDue', () => {
  it('runs from the reminder date for 60 days, across the new year', () => {
    expect(isReminderDue({ month: 11, day: 1 }, '2026-10-31')).toBe(false);
    expect(isReminderDue({ month: 11, day: 1 }, '2026-11-01')).toBe(true);
    expect(isReminderDue({ month: 11, day: 1 }, '2026-12-30')).toBe(true);
    expect(isReminderDue({ month: 11, day: 1 }, '2026-12-31')).toBe(false);
    expect(isReminderDue({ month: 12, day: 15 }, '2027-01-20')).toBe(true);
  });
});
