import { expect, type Locator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { DebuggerPage } from './debugger-page';
import { boxOf, type Box, expectNoHorizontalOverflow } from './page-fit';

const panes = ['Files', 'Code', 'Variables', 'Diagram'] as const;
type Pane = (typeof panes)[number];

export class MobileDebugger {
  constructor(private readonly debuggerPage: DebuggerPage) {}

  private get page() {
    return this.debuggerPage.page;
  }

  private get panels(): Record<Pane, Locator> {
    return {
      Files: this.page.locator('.Onboarding-sidebar'),
      Code: this.page.locator('.ace_editor'),
      Variables: this.page.locator('.Onboarding-inspectionMenu'),
      Diagram: this.debuggerPage.visualiser,
    };
  }

  get inspectTab() {
    return this.page.getByRole('tab', { name: 'Inspect', exact: true });
  }

  private button(name: Pane) {
    return this.page.getByRole('button', { name, exact: true });
  }

  async openWorkspace() {
    await this.page.addInitScript(() => localStorage.setItem('Onboarding', 'done'));
    await this.page.goto('/debugger');
  }

  async seedInvalidTourProgram() {
    const name = 'compile_error.c';
    const data = readFileSync(new URL(`../programs/${name}`, import.meta.url), 'utf8');
    await this.page.addInitScript(({ name, data }) => {
      const file = { name, data, type: 'file', path: `root/e2e/${name}`, parentPath: 'root/e2e' };
      const e2e = { name: 'e2e', type: 'dir', path: 'root/e2e', parentPath: 'root', children: { [name]: file } };
      localStorage.setItem('fileSystem', JSON.stringify({ name: 'root', type: 'dir', path: 'root', children: { e2e } }));
    }, { name, data });
  }

  async openTourProgram(folder: string, file: string) {
    await this.page.goto('/debugger');
    await this.advanceTour(1, 2, 3, 4, 5, 6, 7);
    await this.openTourFolder('root');
    await this.advanceTour(9);
    await this.openTourFolder(folder);
    await this.debuggerPage.selectProgram(file);
    await this.expectTourStep(11);
  }

  get tourHeading() {
    return this.page.getByRole('alertdialog').getByRole('heading');
  }

  get rootFolder() {
    return this.panels.Files.getByRole('button', { name: 'root', exact: true });
  }

  get startTourButton() {
    return this.page.getByRole('button', { name: 'Start Onboardings' });
  }

  get editingHello() {
    return this.page.getByText('Editing hello.c', { exact: true });
  }

  async startTourDuringCompile() {
    // Keep both clicks in the same task so the compiler cannot reply between them.
    await this.page.evaluate(() => {
      document.querySelector<HTMLButtonElement>('.Onboarding-compileButton')!.click();
      document.querySelector<HTMLButtonElement>('button.onboardingButton')!.click();
    });
    await this.expectTourStep(1);
  }

  /** Fails unless every control receives a tap at its centre while the notification is on screen. */
  private async expectTappableDuringSessionNotification(controls: Record<string, Locator>) {
    const notice = this.page.getByText('Debug session started.', { exact: true });
    await expect(notice, 'compiling should announce the new session').toBeVisible();
    // Sample everything in one task. A tap alone can retry until the notification disappears.
    const handles = await Promise.all(Object.values(controls).map(control => control.elementHandle()));
    const { noticeVisible, receivesTap } = await notice.evaluate((notification, buttons) => ({
      noticeVisible: notification.checkVisibility({ visibilityProperty: true }),
      receivesTap: buttons.map(button => {
        const { x, y, width, height } = button!.getBoundingClientRect();
        return button!.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    }), handles);
    expect(noticeVisible, 'the session notification should still be visible when checking the controls').toBe(true);
    const blocked = Object.keys(controls).filter((_, index) => !receivesTap[index]);
    expect(blocked, 'the session notification should leave the centre of every control tappable').toEqual([]);
  }

  async unlockDuringSessionNotification() {
    const unlock = this.page.getByRole('button', { name: 'Unlock Visualizer View' });
    await this.expectTappableDuringSessionNotification({ 'Diagram lock': unlock });
    await unlock.tap();
    await expect(this.page.getByRole('button', { name: 'Lock Visualizer View', exact: true }),
      'tapping the lock should unlock the diagram').toBeVisible();
  }

  async createFolderDuringSessionNotification() {
    const toolbarButton = (name: string) => this.panels.Files.getByRole('button', { name, exact: true });
    const createFolder = toolbarButton('Create new folder');
    await this.expectTappableDuringSessionNotification({
      'Create new file': toolbarButton('Create new file'),
      'Create new folder': createFolder,
      'Delete this file': toolbarButton('Delete this file'),
    });
    await createFolder.tap();
    await expect(this.page.getByRole('dialog').getByText('Create New Folder'),
      'tapping Create new folder should open its dialog').toBeVisible();
  }

  private get timeline() {
    return this.page.getByRole('slider', { name: 'Debugger timeline' });
  }

  private get playButton() {
    return this.page.getByRole('button', { name: 'Play', exact: true });
  }

  private async lastLoadedStep() {
    return Number(await this.timeline.getAttribute('max'));
  }

  /** Taps Play and waits for it to load steps after the last one, without moving off `step`. */
  async loadMoreStepsWithPlay({ from: step }: { from: number }) {
    const before = await this.lastLoadedStep();
    await this.tapPlay();
    await expect.poll(() => this.lastLoadedStep(),
      `tapping Play at step ${step} should load steps after ${before}`).toBeGreaterThan(before);
    // The button is called Buffering, and the timeline ignores input, until every step has loaded.
    await expect(this.playButton, 'Play should return once its steps have loaded').toBeVisible();
    await expect(this.timeline, `tapping Play should leave the timeline at step ${step}`).toHaveValue(String(step));
  }

  /** Taps the centre of Play as a finger would. locator.tap() waits for whatever covers it to go away. */
  private async tapPlay() {
    await expect(this.playButton, 'Play should be ready for a tap').toBeEnabled();
    const { x, y } = this.centreOf(await boxOf(this.playButton, 'Play'));
    await this.page.touchscreen.tap(x, y);
  }

  private centreOf(box: Box) {
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  }

  /** Moves along the timeline with the arrow keys until its value label sits over the centre of Play. */
  async moveTimelineLabelOverPlay(): Promise<number> {
    const label = this.page.locator('.MuiSlider-valueLabelOpen');
    const centre = this.centreOf(await boxOf(this.playButton, 'Play'));
    await this.timeline.press('Home');
    const lastStep = await this.lastLoadedStep();
    for (let step = 1; step <= lastStep; step += 1) {
      await this.timeline.press('ArrowRight');
      await expect(this.timeline, `ArrowRight should reach step ${step}`).toHaveValue(String(step));
      await label.evaluate(element => Promise.all(
        element.closest('.MuiSlider-root')!.getAnimations({ subtree: true }).map(animation => animation.finished),
      ));
      const box = await boxOf(label, `the label at step ${step}`);
      if (box.left < centre.x && centre.x < box.right && box.top < centre.y && centre.y < box.bottom) return step;
    }
    throw new Error(`the timeline label never covered the centre of Play (${centre.x}, ${centre.y}) in ${lastStep} steps`);
  }

  async expectTourStep(step: number) {
    const next = this.page.getByRole('button', { name: `Next (${step} of ` });
    await expect(next, `the mobile debugger tour should reach step ${step}`).toBeVisible();
    return next;
  }

  async advanceTour(...steps: number[]) {
    for (const step of steps) {
      const next = await this.expectTourStep(step);
      await next.click();
    }
  }

  private async openTourFolder(name: string) {
    await this.panels.Files.getByText(name, { exact: true }).click();
  }

  async skipTour() {
    await this.page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(this.page.getByRole('alertdialog'), 'Skip should dismiss the debugger tour').toBeHidden();
  }

  async select(name: Pane) {
    await this.button(name).click();
    await this.expectPane(name);
  }

  fileButton(name: string) {
    return this.panels.Files.getByRole('button', { name, exact: true }).and(this.page.locator('button'));
  }

  async expectPane(active: Pane) {
    const width = this.page.viewportSize()!.width;
    const context = `${width}px debugger showing ${active}`;
    for (const name of panes) {
      const button = this.button(name);
      await expect(button, `${context} should mark only ${active} as pressed`).toHaveAttribute(
        'aria-pressed', String(active === name),
      );
      await expect(button, `${context} should keep ${name} reachable`).toBeInViewport({ ratio: 0.99 });
      const panel = this.panels[name];
      await expect(panel, `${context} should keep ${name} mounted`).toBeAttached();
      await expect(panel, `${context} should display only ${active}`).toBeVisible({ visible: active === name });
    }

    const panel = this.panels[active];
    await expect(panel, `${context} should fit on screen`).toBeInViewport({ ratio: 0.99 });
    const box = await boxOf(panel, context);
    expect(box.right - box.left, `${context} should use the available width`).toBeGreaterThanOrEqual(width * 0.9);
    await expectNoHorizontalOverflow(this.page, context);

    const controls = {
      compile: this.debuggerPage.compileButton,
      play: this.page.locator('.Onboarding-playButton'),
      back: this.debuggerPage.stepBackButton,
      forward: this.debuggerPage.stepForwardButton,
    };
    for (const [name, control] of Object.entries(controls)) {
      await expect(control, `${context} should keep ${name} in view`).toBeInViewport({ ratio: 0.99 });
    }
  }

  async expectUsableCode() {
    const width = this.page.viewportSize()!.width;
    const text = this.panels.Code.locator('.ace_scroller');
    await expect(text, 'hello.c should render in the phone editor').toContainText('hello from structs');
    await expect(text, 'the editable area should fit on screen').toBeInViewport({ ratio: 0.99 });
    const editor = await boxOf(text, 'hello.c source');
    expect(editor.right - editor.left, 'source after the gutter should fill most of the phone').toBeGreaterThan(width * 0.75);
    const output = this.debuggerPage.console;
    await expect(output, 'the console should fit below the source').toBeInViewport({ ratio: 0.99 });
    const consoleBox = await boxOf(output, 'hello.c console');
    expect(consoleBox.top, 'the console should not cover the editor').toBeGreaterThanOrEqual(editor.bottom);
    expect(consoleBox.right - consoleBox.left, 'the console should span the phone').toBeGreaterThan(width * 0.9);
    expect(consoleBox.bottom - consoleBox.top, 'the console should fit several lines of output').toBeGreaterThan(80);
  }

  async expectDesktop() {
    const context = `${this.page.viewportSize()!.width}px desktop debugger`;
    for (const name of panes) {
      await expect(this.button(name), `${context} should hide the ${name} switch`).toBeHidden();
      await expect(this.panels[name], `${context} should show ${name} alongside the other panes`).toBeVisible();
      await expect(this.panels[name], `${context} should fit ${name} on screen`).toBeInViewport({ ratio: 0.99 });
    }
    const files = await boxOf(this.panels.Files, context);
    const code = await boxOf(this.panels.Code, context);
    const variables = await boxOf(this.panels.Variables, context);
    const diagram = await boxOf(this.panels.Diagram, context);
    expect(files.right, `${context} should keep Files left of Code`).toBeLessThanOrEqual(code.left);
    expect(code.right, `${context} should keep Code left of Variables and Diagram`).toBeLessThanOrEqual(
      Math.min(variables.left, diagram.left),
    );
    expect(variables.bottom, `${context} should stack Variables above Diagram`).toBeLessThanOrEqual(diagram.top);
  }
}
