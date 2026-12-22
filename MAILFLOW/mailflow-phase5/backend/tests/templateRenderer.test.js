import { describe, it, expect } from 'vitest';
import {
  findPlaceholderErrors,
  listPlaceholders,
  renderSubject,
  renderBodyHtml,
  renderBodyText,
  renderTemplate,
} from '../services/templateRenderer.js';

const priya = { name: 'Priya Sharma', email: 'priya@example.com' };

describe('Phase 4: template renderer', () => {
  describe('placeholders', () => {
    it('replaces {{name}}, {{firstName}} and {{email}} for each recipient', () => {
      const body = 'Hello {{name}},\nHi {{firstName}}! We will write to {{ email }}.';
      expect(renderBodyText(body, priya)).toBe('Hello Priya Sharma,\nHi Priya! We will write to priya@example.com.');
      expect(renderBodyText(body, { name: 'Rahul', email: 'rahul@x.com' })).toContain('Hello Rahul,');
    });

    it('accepts valid placeholders', () => {
      expect(findPlaceholderErrors('Hello {{name}} {{ email }} {{firstName}}')).toEqual([]);
      expect(listPlaceholders('{{name}} {{name}} {{email}}')).toEqual(['name', 'email']);
    });

    it('reports unsupported placeholders', () => {
      const [error] = findPlaceholderErrors('Hi {{phone}} and {{constructor}} and {{}}');
      expect(error).toMatch(/Unsupported placeholders: \{\{phone\}\}, \{\{constructor\}\}, \{\{\}\}/);
    });

    it('reports broken placeholders', () => {
      expect(findPlaceholderErrors('Hello {{name}')).toEqual(['A placeholder is not closed properly. Write placeholders like {{name}}.']);
      expect(findPlaceholderErrors('Hello name}}')).toHaveLength(1);
    });

    it('does not resolve object prototype keys (no access to JS internals)', () => {
      expect(renderBodyText('{{constructor}} {{__proto__}}', priya)).toBe('{{constructor}} {{__proto__}}');
    });
  });

  describe('safety', () => {
    it('escapes HTML typed in the template', () => {
      const html = renderBodyHtml('<script>alert(1)</script><img src=x onerror=alert(1)>', priya);
      expect(html).not.toContain('<script>');
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;script&gt;');
    });

    it('escapes HTML inside contact data', () => {
      const html = renderBodyHtml('Hello {{name}}', { name: '<b onclick="x">Eve</b>', email: 'e@x.com' });
      expect(html).toContain('Hello &lt;b onclick=&quot;x&quot;&gt;Eve&lt;/b&gt;');
    });

    it('does not let contact data trigger formatting', () => {
      const html = renderBodyHtml('Hi {{name}}', { name: '**bold** [x](https://evil.com)', email: 'e@x.com' });
      expect(html).not.toContain('<strong>');
      expect(html).not.toContain('<a ');
    });

    it('only creates http(s) and mailto links', () => {
      expect(renderBodyHtml('[click](javascript:alert(1))', priya)).not.toContain('<a ');
      expect(renderBodyHtml('[site](https://mailflow.test/a?b=1)', priya)).toContain('<a href="https://mailflow.test/a?b=1"');
      expect(renderBodyHtml('[mail](mailto:team@club.org)', priya)).toContain('href="mailto:team@club.org"');
    });

    it('removes line breaks from subjects (header injection)', () => {
      expect(renderSubject('Hi {{name}}\r\nBcc: victim@x.com', priya)).toBe('Hi Priya Sharma Bcc: victim@x.com');
    });

    it('treats template code as text (no template-engine execution)', () => {
      const text = '{{ process.exit() }} <%= 7*7 %> ${7*7}';
      expect(renderBodyText(text, priya)).toBe(text);
      expect(findPlaceholderErrors(text)).toHaveLength(1);
    });
  });

  describe('formatting', () => {
    it('supports bold, italic, links, paragraphs and line breaks', () => {
      const html = renderBodyHtml('**Big** news, *really*.\nSecond line\n\nNew paragraph', priya);
      expect(html).toContain('<strong>Big</strong>');
      expect(html).toContain('<em>really</em>');
      expect(html).toContain('Second line');
      expect(html).toContain('<br>');
      expect(html.match(/<p /g)).toHaveLength(2);
    });

    it('produces a matching plain-text version', () => {
      expect(renderBodyText('**Hi** [site](https://x.com)', priya)).toBe('Hi site (https://x.com)');
    });

    it('renderTemplate returns subject, full html document and text', () => {
      const out = renderTemplate({ subject: 'Hi {{firstName}}', body: 'Hello {{name}}' }, priya, { footer: 'Footer text' });
      expect(out.subject).toBe('Hi Priya');
      expect(out.html).toMatch(/^<!DOCTYPE html>/);
      expect(out.html).toContain('Hello Priya Sharma');
      expect(out.html).toContain('Footer text');
      expect(out.text).toBe('Hello Priya Sharma');
    });
  });
});
