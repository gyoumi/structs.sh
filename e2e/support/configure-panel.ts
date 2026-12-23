import { expect, type Locator, type Page } from '@playwright/test';

/** The roles a struct or a pointer variable can have in the Configure panel. */
export type Role = 'Linked List Node' | 'Binary Tree Node' | 'Not Visualized';

const ROLES: Role[] = ['Linked List Node', 'Binary Tree Node', 'Not Visualized'];

/** The captions of a role's field selects. */
export type FieldCaption = 'Node Data' | 'Next Node' | 'Left Child' | 'Right Child';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The Configure panel of the visual debugger. A row is one struct type or one
 * stack variable: its name as the panel prints it (`struct node`, `Tree t`),
 * the button reading its role, and below that the role's field selects or
 * its error. DebuggerPage gives it; tests go through it.
 */
export class ConfigurePanel {
  constructor(
    private readonly page: Page,
    private readonly panel: Locator,
  ) {}

  /** The role the row for `label` reads. */
  async roleOf(label: string): Promise<string> {
    const button = this.roleButtons(await this.row(label)).first();
    return ((await button.textContent()) ?? '').trim();
  }

  /** Opens the row's role menu and picks `role`. */
  async setRole(label: string, role: Role): Promise<void> {
    const row = await this.row(label);
    await this.roleButtons(row).first().click();
    const option = row.getByRole('button', { name: role, exact: true }).last();
    try {
      await option.click({ timeout: 5_000 });
    } catch {
      throw new Error(
        `\`${label}\`'s role menu didn't offer "${role}" within 5000ms; the row reads: ${await this.rowText(label)}`,
      );
    }
    await expect(this.roleButtons(row).first(), `\`${label}\`'s role after picking "${role}"`).toHaveText(role);
  }

  /** The field named in the select beside `caption`, or null when the row has no such select. */
  async fieldShown(label: string, caption: FieldCaption): Promise<string | null> {
    const select = this.select(await this.row(label), caption);
    if ((await select.count()) === 0) return null;
    return ((await select.textContent()) ?? '').trim().split(/\s+/).at(-1) ?? '';
  }

  /** Picks the field named `name` (the last word of `int key`) in the select beside `caption`. */
  async pickField(label: string, caption: FieldCaption, name: string): Promise<void> {
    const select = this.select(await this.row(label), caption);
    if ((await select.count()) === 0) {
      throw new Error(`\`${label}\`'s row has no select beside "${caption}"; the row reads: ${await this.rowText(label)}`);
    }
    await select.click();
    const options = this.page.getByRole('option');
    const option = options.filter({ hasText: new RegExp(`(^|\\s)${escape(name)}$`) });
    try {
      await option.first().click({ timeout: 5_000 });
    } catch {
      throw new Error(
        `"${caption}" in \`${label}\`'s row offers ${JSON.stringify(await options.allTextContents())}; not ${name}`,
      );
    }
  }

  /** The row's text, whitespace collapsed, for checking an error it shows. */
  async rowText(label: string): Promise<string> {
    return ((await (await this.row(label)).textContent()) ?? '').replace(/\s+/g, ' ').trim();
  }

  /**
   * The row for `label`: the largest element around the printed name that
   * holds no other printed name.
   */
  private async row(label: string): Promise<Locator> {
    const name = this.panel.locator('pre').filter({ hasText: new RegExp(`^\\s*${escape(label)}\\s*$`) });
    try {
      await expect(name.first()).toBeVisible({ timeout: 5_000 });
    } catch {
      const printed = await this.panel.locator('pre').allTextContents();
      throw new Error(`the Configure panel prints no \`${label}\`; it prints: ${printed.map((p) => `\`${p.trim()}\``).join(', ')}`);
    }
    return name.first().locator('xpath=ancestor::*[count(.//pre)=1][last()]');
  }

  private roleButtons(row: Locator): Locator {
    return row.getByRole('button').filter({ hasText: new RegExp(`^\\s*(${ROLES.map(escape).join('|')})\\s*$`) });
  }

  private select(row: Locator, caption: FieldCaption): Locator {
    return row.getByText(caption, { exact: true }).locator('..').getByRole('combobox');
  }
}
