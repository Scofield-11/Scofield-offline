import { test, expect } from '@playwright/test';
import { fixtureVocabs, seed, selectSet } from './fixtures';

const english = fixtureVocabs.filter(word => word.language === 'en');
const largeSet = Array.from({ length: 17 }, (_, i) => ({
  id: 100 + i, set_id: 3, language: 'en', word: `word-${i}`,
  meaning: i === 0 ? 'nghĩa rất dài '.repeat(45).trim() : `nghĩa ${i}`,
}));

async function composingEnter(input) {
  await input.dispatchEvent('compositionstart');
  await input.press('Enter');
  await expect(input).toBeFocused();
  await input.dispatchEvent('compositionend');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await expect(input).toBeFocused();
}

for (const format of ['Tự luận', 'Toàn diện']) {
  test(`mobile Enter and IME traverse every field in ${format} without submitting`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page);
    await page.goto('/test');
    await selectSet(page, format === 'Tự luận' ? 'QA English' : 'QA Kanji');
    await page.locator('.test-lobby-format-title').filter({ hasText: format }).click();
    await page.getByRole('button', { name: 'Bắt đầu làm bài' }).click();
    const fields = page.locator('.test-question-card input');
    await fields.first().fill('đang gõ');
    await composingEnter(fields.first());
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: 325 });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    const count = await fields.count();
    for (let i = 0; i < count; i++) {
      await expect(fields.nth(i)).toBeFocused();
      await expect(fields.nth(i)).toHaveAttribute('enterkeyhint', i + 1 === count ? 'done' : 'next');
      if (i > 0) {
        const clear = await fields.nth(i).evaluate(input => {
          const box = input.getBoundingClientRect();
          return box.top >= document.querySelector('.mobile-sticky-top').getBoundingClientRect().bottom &&
                 box.bottom <= Math.min(visualViewport.height, document.querySelector('.mobile-bottom-bar').getBoundingClientRect().top);
        });
        expect(clear).toBe(true);
      }
      if (i === 0) {
        const movedSynchronously = await fields.first().evaluate(input => {
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
          return document.activeElement === document.querySelectorAll('.test-question-card input')[1];
        });
        expect(movedSynchronously).toBe(true);
      } else await page.keyboard.press('Enter');
    }
    await expect(page.getByRole('button', { name: /Nộp bài ngay/ })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('scofield_db_test_histories')))).toEqual([]);
  });
}

test('choice auto-advance is optional and focuses the next mixed typing question', async ({ page }) => {
  await seed(page, { vocabs: largeSet });
  await page.goto('/test');
  await selectSet(page, 'QA English');
  const toggle = page.getByRole('switch', { name: /Tự chuyển câu/ });
  await expect(toggle).not.toBeChecked();
  const start = page.getByRole('button', { name: 'Bắt đầu làm bài' });
  await start.click();
  const firstChoice = page.locator('.test-option-btn').first();
  await firstChoice.click();
  await expect(firstChoice).toBeFocused();
  await page.getByRole('button', { name: 'Thoát', exact: true }).click();
  await page.getByRole('button', { name: 'Hủy bài thi' }).click();
  await page.getByText('Hỗn hợp', { exact: true }).first().click();
  await toggle.check();
  await page.evaluate(() => {
    let state = 10;
    Math.random = () => ((state = Math.imul(1664525, state) + 1013904223 >>> 0) / 2 ** 32);
  });
  await start.click();
  const cards = page.locator('.test-question-card');
  await expect(cards).toHaveCount(17);
  const types = await cards.evaluateAll(nodes => nodes.map(card => Boolean(card.querySelector('input'))));
  const index = types.findIndex((typing, i) => !typing && types[i + 1]);
  expect(index).toBeGreaterThanOrEqual(0);
  await cards.nth(index).getByRole('button').first().click();
  await expect(cards.nth(index + 1).getByRole('textbox')).toBeFocused();
});

test('SRS typing keeps the same focused input and rejects a late IME commit', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await seed(page);
  await page.goto('/learn');
  await selectSet(page, 'QA English');
  await page.getByRole('button', { name: 'Bắt đầu rèn luyện' }).click();
  const question = page.locator('.card-body h3');
  const meaning = prompt => english.find(word => word.word === prompt).meaning;
  for (let i = 0; i < english.length; i++) {
    const prompt = await question.innerText();
    await page.locator('.learn-option-btn').filter({ hasText: meaning(prompt) }).click();
    if (i + 1 < english.length) await expect(question).not.toHaveText(prompt);
  }
  const input = page.getByRole('textbox');
  await expect(input).toBeFocused();
  const firstPrompt = await question.innerText();
  await input.fill(meaning(firstPrompt));
  await composingEnter(input);
  await expect(question).toHaveText(firstPrompt);
  const original = await input.elementHandle();
  await original.evaluate(node => node.addEventListener('blur', () => { node.dataset.blurred = 'true'; }));
  await input.press('Enter');
  await expect(question).not.toHaveText(firstPrompt);
  expect(await original.evaluate(node => node === document.activeElement && !node.dataset.blurred)).toBe(true);
  await input.evaluate(node => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, 'ちち');
    node.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'ちち', inputType: 'insertCompositionText' }));
  });
  await expect(input).toHaveValue('');
  await page.keyboard.type('a');
  await expect(input).toHaveValue('a');
});

test('SRS timer pauses while hidden, continues behind the toggle and freezes on the summary', async ({ page }) => {
  await seed(page);
  await page.clock.install();
  await page.goto('/learn');
  await selectSet(page, 'QA Japanese');
  await page.getByRole('button', { name: 'Bắt đầu rèn luyện' }).click();
  const timer = page.locator('.study-clock');
  await page.clock.fastForward(12000);
  await expect(timer).toHaveText(/00:1[2-4]/);
  const visibility = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  const paused = await timer.innerText();
  await page.clock.fastForward(65000);
  await expect(timer).toHaveText(paused);
  await visibility(false);
  await timer.click();
  await expect(timer).toHaveText('');
  await page.clock.fastForward(6000);
  await timer.click();
  await expect(timer).toHaveText(/00:(1[89]|2[0-2])/);
  await page.locator('.learn-option-btn').click();
  await page.getByRole('textbox').fill('mèo');
  await page.keyboard.press('Enter');
  const summary = page.locator('.study-time-summary strong');
  await expect(summary).toHaveText(/00:(1[89]|2[0-3])/);
  const finalTime = await summary.innerText();
  await page.clock.fastForward(30000);
  await expect(summary).toHaveText(finalTime);
});

test('SRS reads the prompt on request, Alt+K skips, Enter continues after using the speaker', async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    window.spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    speechSynthesis.getVoices = () => [{ name: 'Test', lang: 'en-US' }, { name: 'Test', lang: 'vi-VN' }];
    speechSynthesis.speak = utterance => window.spoken.push(utterance.text);
  });
  await page.goto('/learn');
  await selectSet(page, 'QA English');
  await page.getByRole('button', { name: 'Bắt đầu rèn luyện' }).click();
  const question = page.locator('.card-body h3');
  const prompt = await question.innerText();
  const toggle = page.getByRole('switch', { name: 'Tự đọc câu hỏi' });
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect.poll(() => page.evaluate(() => window.spoken)).toEqual([prompt]);
  await page.keyboard.press('Alt+k');
  await expect(page.getByRole('button', { name: 'Đã hiểu, tiếp tục' })).toBeVisible();
  await page.getByTitle('Nghe lại').click();
  await page.keyboard.press('Enter');
  await expect(question).not.toHaveText(prompt);
  const next = await question.innerText();
  await expect.poll(() => page.evaluate(() => window.spoken.at(-1))).toBe(next);
  await toggle.uncheck();
  await page.keyboard.press('Alt+k');
  await page.getByRole('button', { name: 'Đã hiểu, tiếp tục' }).blur();
  await page.keyboard.press('Enter');
  await expect(question).not.toHaveText(next);
});

async function expectBoardFits(page) {
  const fits = await page.locator('.match-board').evaluate(board => {
    const root = document.scrollingElement;
    const header = document.querySelector('.match-toolbar').getBoundingClientRect();
    return root.scrollHeight <= window.innerHeight + 1 && root.scrollWidth <= window.innerWidth + 1 &&
      [...board.children].every(card => {
        const rect = card.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.top >= header.bottom &&
          rect.bottom <= window.innerHeight + 1 && rect.height >= 44 && rect.width >= 44;
      });
  });
  expect(fits).toBe(true);
}

for (const [width, height, theme, capacity] of [[360, 568, 'dark', 4], [1280, 720, 'light', 8]]) {
  test(`Match pages the whole set without scrolling at ${width}px, saves the full-size record`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, { vocabs: largeSet });
    await page.goto('/match');
    await page.evaluate(themeName => document.documentElement.dataset.theme = themeName, theme);
    await selectSet(page, 'QA English');
    await page.getByRole('button', { name: 'Tất cả (17 cặp)' }).click();
    await page.getByRole('button', { name: 'Bắt đầu ván đấu' }).click();
    const board = page.locator('.match-board');
    const cards = board.getByRole('button');
    const first = cards.first();
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await first.click();
    await expect(first).toHaveAttribute('aria-pressed', 'false');
    await expectBoardFits(page);
    await page.getByTitle('Toàn màn hình').click();
    await expectBoardFits(page);
    await page.getByTitle('Toàn màn hình').click();
    await page.getByRole('button', { name: 'Thoát', exact: true }).click();
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    const seen = new Set();
    const totalStages = Math.ceil(largeSet.length / capacity);
    for (let i = 1; i <= totalStages; i++) {
      await expect(page.locator('.match-progress strong')).toHaveText(`Màn ${i}/${totalStages}`);
      await expectBoardFits(page);
      const faces = await cards.evaluateAll(buttons => buttons.map(button => button.title));
      const pairs = largeSet.filter(item => faces.includes(item.word));
      expect(pairs.length).toBeGreaterThanOrEqual(2);
      expect(pairs.length).toBeLessThanOrEqual(capacity);
      expect(faces.length).toBe(pairs.length * 2);
      for (const pair of pairs) {
        expect(seen.has(pair.word)).toBe(false);
        seen.add(pair.word);
        await board.getByTitle(pair.word, { exact: true }).click();
        await board.getByTitle(pair.meaning, { exact: true }).click();
        await expect(page.locator('.match-progress span')).toHaveText(`${seen.size}/17 cặp`);
      }
    }
    expect(seen.size).toBe(largeSet.length);
    await expect(page.getByRole('button', { name: 'Chơi lại' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('matchBest_3_17_vocab'))).toMatch(/^\d+$/);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('matchBest_'))))
      .toEqual(['matchBest_3_17_vocab']);
    await page.getByRole('button', { name: 'Thoát', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Bắt đầu ván đấu' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

test('60-second challenge deals another stage, keeps combo scoring and stops at expiry', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.clock.install();
  await seed(page);
  await page.goto('/match');
  await selectSet(page, 'QA English');
  await page.getByRole('button', { name: /Thử thách 60s/ }).click();
  await page.getByRole('button', { name: 'Bắt đầu ván đấu' }).click();
  await expectBoardFits(page);
  for (const pair of english) {
    await page.getByTitle(pair.word, { exact: true }).click();
    await page.getByTitle(pair.meaning, { exact: true }).click();
  }
  await expect(page.locator('.match-progress strong')).toHaveText('Màn 2');
  await expect(page.locator('.match-score')).toContainText('100');
  await page.clock.runFor(61000);
  await expect(page.getByRole('button', { name: 'Chơi lại' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('matchScore_3_vocab'))).toBe('100');
  await page.getByRole('button', { name: 'Thoát', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bắt đầu ván đấu' })).toBeVisible();
});
