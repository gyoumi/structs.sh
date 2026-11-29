import { expect, type Locator, type Page } from '@playwright/test';
import { topicTitles, type TopicSlug } from './topics';

const CRUMBS_TITLE = 'Structs CRUMBS';
const CRUMBS_ACRONYM = 'Coding Riddles Using/Manipulating Basic Structures';
const CRUMBS_LEDE = 'Test your understanding of algorithms each day.';
const CRUMBS_CTA = 'Play today’s crumb';

type Box = { left: number; top: number; right: number; bottom: number };

export type CrumbsTitleLayout = {
  viewportWidth: number;
  /** The box of the text "Structs" in the heading, or null if the heading doesn't contain it. */
  word: Box | null;
  tiles: { letter: string; box: Box }[];
  /** The acronym line and the lede, when they are laid out. */
  below: { text: string; box: Box }[];
};

/** True when the two boxes share any area (touching edges don't count). */
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const showBox = (b: Box) =>
  `(x ${Math.round(b.left)}..${Math.round(b.right)}, y ${Math.round(b.top)}..${Math.round(b.bottom)})`;

/**
 * Drives the landing page, the 404 page and the feedback form.
 *
 * Like visualiser-page.ts, this is the only place that knows their markup.
 */
export class LandingPage {
  constructor(readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.goto('/');
    await expect(
      this.page.getByText(/interactive learning platform/),
      'Landing page /: the hero should describe structs.sh as an interactive learning platform',
    ).toBeVisible();
  }

  async openTopic(topic: TopicSlug): Promise<void> {
    await this.page.getByRole('radio', { name: topicTitles[topic] }).click();
    await this.page.getByRole('link', { name: `Open ${topicTitles[topic]}` }).click();
  }

  async openDebugger(): Promise<void> {
    await this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Debugger' }).click();
  }

  /** Clicks the `Crumbs` link in the landing page's Main navigation. */
  async openCrumbsFromNav(): Promise<void> {
    const link = this.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Crumbs', exact: true });
    await expect(
      link,
      'Landing page <nav aria-label="Main"> should contain a link named "Crumbs" (to /crumbs) beside Visualiser, Debugger and GitHub',
    ).toBeVisible();
    await link.click();
  }

  /** Clicks the "Play today’s crumb" action in the hero (the section labelled by the structs.sh heading). */
  async openCrumbsFromHero(): Promise<void> {
    const hero = this.page.getByRole('region', { name: 'structs.sh', exact: true });
    await expect(hero, 'Landing page should show the hero <section aria-labelledby="hero-title"> named "structs.sh"').toBeVisible();
    const link = hero.getByRole('link', { name: CRUMBS_CTA, exact: true });
    await expect(
      link,
      `Hero actions should include a link named exactly "${CRUMBS_CTA}" (curly apostrophe, to /crumbs) beside "Pick a structure" and "Open the debugger"`,
    ).toBeVisible();
    await link.click();
  }

  /** The landing page band between the structure picker and About that introduces Structs CRUMBS. */
  crumbsPromoRegion(): Locator {
    return this.page.getByRole('region', { name: CRUMBS_TITLE, exact: true });
  }

  /** The band's level-2 heading, named exactly `Structs CRUMBS`. */
  private crumbsHeading(): Locator {
    return this.crumbsPromoRegion().getByRole('heading', { level: 2, name: CRUMBS_TITLE, exact: true });
  }

  /** Asserts the Structs CRUMBS band is shown: its heading, the acronym line, the lede and the call to action. */
  async expectCrumbsPromoInfo(): Promise<void> {
    const region = this.crumbsPromoRegion();
    await expect(
      region,
      `Landing page should have a <section> whose accessible name is exactly "${CRUMBS_TITLE}" (aria-labelledby its h2); ` +
        `regions on the page: ${JSON.stringify(await this.ariaNames(this.page.getByRole('region')))}`,
    ).toBeVisible();
    await expect(
      this.crumbsHeading(),
      `The ${CRUMBS_TITLE} section should have a level-2 heading whose accessible name is exactly "${CRUMBS_TITLE}" ` +
        `(whitespace-normalised); headings in it: ${JSON.stringify(await this.ariaNames(region.getByRole('heading')))}`,
    ).toBeVisible();
    await expect(
      region.getByText(CRUMBS_ACRONYM, { exact: true }),
      `The ${CRUMBS_TITLE} section should show a line reading exactly "${CRUMBS_ACRONYM}" under the heading`,
    ).toBeVisible();
    await expect(
      region.getByText(CRUMBS_LEDE, { exact: true }),
      `The ${CRUMBS_TITLE} section should keep the lede "${CRUMBS_LEDE}"`,
    ).toBeVisible();
    await expect(
      region.getByRole('link', { name: CRUMBS_CTA, exact: true }),
      `The ${CRUMBS_TITLE} section should contain a link named exactly "${CRUMBS_CTA}" (to /crumbs)`,
    ).toBeVisible();
  }

  /** Clicks the "Play today’s crumb" link inside the Structs CRUMBS band. */
  async openCrumbsFromPromo(): Promise<void> {
    const link = this.crumbsPromoRegion().getByRole('link', { name: CRUMBS_CTA, exact: true });
    await expect(
      link,
      `The ${CRUMBS_TITLE} section should contain a link named exactly "${CRUMBS_CTA}" (to /crumbs)`,
    ).toBeVisible();
    await link.click();
  }

  /**
   * Where the Structs CRUMBS heading draws its word "Structs", its letter tiles, and the text under it.
   * A tile is any element inside the h2 with no child elements whose text is one capital letter, in
   * document order, so this reads the tiles without knowing their markup.
   */
  async crumbsTitleLayout(): Promise<CrumbsTitleLayout> {
    await expect(this.crumbsHeading(), `the "${CRUMBS_TITLE}" h2 should be visible before reading its layout`).toBeVisible();
    await this.crumbsHeading().scrollIntoViewIfNeeded();
    const heading = await this.crumbsHeading().evaluate((h2): Omit<CrumbsTitleLayout, 'below'> => {
      const box = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      let word: Box | null = null;
      const walker = document.createTreeWalker(h2, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.textContent?.indexOf('Structs') ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 'Structs'.length);
        word = box(range.getBoundingClientRect());
        break;
      }
      const tiles = [...h2.querySelectorAll('*')]
        .filter((el) => el.childElementCount === 0 && /^[A-Z]$/.test((el.textContent ?? '').trim()))
        .map((el) => ({ letter: (el.textContent ?? '').trim(), box: box(el.getBoundingClientRect()) }));
      return { viewportWidth: window.innerWidth, word, tiles };
    });
    const below: CrumbsTitleLayout['below'] = [];
    for (const text of [CRUMBS_ACRONYM, CRUMBS_LEDE]) {
      const rect = await this.crumbsPromoRegion().getByText(text, { exact: true }).boundingBox();
      if (rect) below.push({ text, box: { left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height } });
    }
    return { ...heading, below };
  }

  /**
   * Everything wrong with how the Structs CRUMBS heading lays out "Structs" and its tiles, as one
   * sentence each, or [] when it is right. Checks: the word "Structs" is there; the tiles read
   * C R U M B S in order; each tile is visible, inside the viewport horizontally, and overlaps neither
   * "Structs", the next tile, the acronym line nor the lede; and "Structs" itself doesn't overlap those
   * lines. With `sameLine`, each tile must also sit to the right of "Structs" on its line.
   */
  async crumbsTileProblems({ sameLine = false } = {}): Promise<string[]> {
    const layout = await this.crumbsTitleLayout();
    const problems: string[] = [];
    if (!layout.word) return [`the h2 does not contain the text "Structs" before the tiles`];
    const word = layout.word;
    const letters = layout.tiles.map((t) => t.letter).join(' ');
    if (letters !== 'C R U M B S') {
      problems.push(
        `expected tiles "C R U M B S" (leaf elements in the h2 whose text is one capital letter, in document order), got "${letters}" with boxes ${JSON.stringify(layout.tiles)}`,
      );
    }
    for (const [i, { letter, box }] of layout.tiles.entries()) {
      const tile = `tile ${letter} at ${showBox(box)}`;
      if (box.right - box.left <= 0 || box.bottom - box.top <= 0) problems.push(`${tile} has no visible size`);
      if (box.left < 0) problems.push(`${tile} starts left of the viewport (x < 0)`);
      if (box.right > layout.viewportWidth) {
        problems.push(`${tile} overflows the ${layout.viewportWidth}px viewport on the right (tiles should wrap below "Structs")`);
      }
      if (overlaps(box, word)) problems.push(`${tile} overlaps the word "Structs" at ${showBox(word)}`);
      for (const { text, box: line } of layout.below) {
        if (overlaps(box, line)) problems.push(`${tile} overlaps the line "${text}" at ${showBox(line)}`);
      }
      const next = layout.tiles[i + 1];
      if (next && overlaps(box, next.box)) problems.push(`${tile} overlaps tile ${next.letter} at ${showBox(next.box)}`);
      if (sameLine && (box.left < word.right || !(box.top < word.bottom && box.bottom > word.top))) {
        problems.push(`${tile} should sit to the right of "Structs" at ${showBox(word)}, on the same line`);
      }
    }
    const laidOut = layout.below.map((l) => l.text);
    if (laidOut.length !== 2) problems.push(`expected the acronym line and the lede under the heading, found only ${JSON.stringify(laidOut)}`);
    for (const { text, box: line } of layout.below) {
      if (overlaps(word, line)) problems.push(`the word "Structs" at ${showBox(word)} overlaps "${text}" at ${showBox(line)}`);
    }
    return problems;
  }

  /** The first line of each match's ARIA snapshot (role and accessible name), for failure messages. */
  private async ariaNames(matches: Locator): Promise<string[]> {
    const names: string[] = [];
    for (let i = 0; i < (await matches.count()); i++) {
      names.push((await matches.nth(i).ariaSnapshot()).split('\n')[0].trim());
    }
    return names;
  }

  /** Asserts the current document has no horizontal overflow. */
  async expectNoHorizontalOverflow(context: string): Promise<void> {
    const { scrollWidth, clientWidth } = await this.page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      scrollWidth,
      `${context}: page should fit without horizontal overflow (scrollWidth ${scrollWidth} > clientWidth ${clientWidth})`,
    ).toBeLessThanOrEqual(clientWidth);
  }

  /** Every external link on the page. */
  async externalLinks(): Promise<string[]> {
    const hrefs = await this.page
      .locator('a[href^="http"], a[href^="mailto:"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    return [...new Set(hrefs)];
  }

  /** The address of the feedback form that the footer's Feedback link opens. */
  async feedbackFormUrl(): Promise<string> {
    return (await this.page.getByRole('link', { name: 'Feedback' }).getAttribute('href')) ?? '';
  }

  /** Opens /feedback and returns the address of the feedback form it loads, without contacting Google. */
  async feedbackAddressTarget(): Promise<string> {
    await this.page.route(/docs\.google\.com/, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    const request = this.page.waitForRequest(/docs\.google\.com\/forms/);
    await this.page.goto('/feedback');
    return (await request).url();
  }

  /** The heading and message of the page shown for an unknown address. */
  async notFoundMessage(): Promise<string> {
    const heading = this.page.getByRole('heading', { level: 1 });
    await expect(heading, `${this.page.url()}: expected the 404 page's level-1 heading ("404") to be visible`).toBeVisible();
    return (await this.page.getByRole('main').innerText()).replace(/\s+/g, ' ');
  }

  async leaveNotFoundPage(): Promise<void> {
    await this.page.getByRole('main').getByRole('link', { name: /home|landing|structs\.sh/i }).first().click();
  }
}
