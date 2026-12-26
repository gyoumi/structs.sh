import { MobileDebugger } from '../support/debugger-mobile';
import { test, expect } from '../support/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('the debugger starts in Files through 860px and shows all panes above it', async ({ debuggerPage, page }) => {
  const mobile = new MobileDebugger(debuggerPage);
  await page.setViewportSize({ width: 860, height: 844 });
  await mobile.openWorkspace();
  await mobile.expectPane('Files');
  await expect(debuggerPage.console, 'Files should hide the console until Code opens').toBeHidden();

  await page.setViewportSize({ width: 861, height: 844 });
  await mobile.expectDesktop();
});

test('a phone keeps hello.c, its output and the current step across panes and desktop resize', async ({
  debuggerPage, page,
}) => {
  const mobile = new MobileDebugger(debuggerPage);
  await debuggerPage.openProgram('hello.c');
  await mobile.expectPane('Code');
  await mobile.expectUsableCode();
  await mobile.select('Files');
  await debuggerPage.selectProgram('hello.c');
  await mobile.expectPane('Code');

  await debuggerPage.startSession();
  await debuggerPage.stepUntilLine(4); // printf
  await mobile.select('Variables');
  await expect(debuggerPage.configurePanel, 'Variables should open Configure').toBeVisible();
  const inspect = mobile.inspectTab;
  await inspect.click();
  await expect(inspect, 'Variables should allow switching to Inspect').toHaveAttribute('aria-selected', 'true');

  await mobile.select('Diagram');
  await debuggerPage.stepForward();
  await mobile.select('Code');
  await expect(debuggerPage.console, 'stepping over printf in Diagram should produce output').toContainText('hello from structs');
  await mobile.select('Files');
  await mobile.select('Code');
  await mobile.expectUsableCode();
  await expect(debuggerPage.console, 'returning from Files should preserve output').toContainText('hello from structs');
  expect(await debuggerPage.currentLine(), 'returning to Code should highlight return on line 5').toBe(5);

  await page.setViewportSize({ width: 1280, height: 844 });
  await mobile.expectDesktop();
  await expect(debuggerPage.console, 'desktop resize should preserve console output').toContainText('hello from structs');
  expect(await debuggerPage.currentLine(), 'desktop resize should keep the current line').toBe(5);
  await debuggerPage.stepBack();
  expect(await debuggerPage.currentLine(), 'step back after resize should return to printf').toBe(4);
});
