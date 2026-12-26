import { expect, type Locator } from '@playwright/test';
import type { DebuggerPage } from './debugger-page';
import { boxOf, expectNoHorizontalOverflow } from './page-fit';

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

  async select(name: Pane) {
    await this.button(name).click();
    await this.expectPane(name);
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
    for (const name of panes) {
      await expect(this.button(name), `desktop should hide the ${name} switch`).toBeHidden();
      await expect(this.panels[name], `desktop should show ${name} alongside the other panes`).toBeInViewport();
    }
  }
}
