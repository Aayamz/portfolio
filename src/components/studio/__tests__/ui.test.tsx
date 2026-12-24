import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  STUDIO_TABS,
  StudioContext,
  pathForTab,
  tabFromPath,
  useStudio,
} from '../context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  ProgressBar,
  Segmented,
  Select,
  Skeleton,
  Textarea,
  Tick,
  copyText,
  emptyToNull,
} from '../ui';
import { makeStudioApi, renderWithStudio } from './test-utils';

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

describe('studio context helpers', () => {
  it('maps studio paths to tabs and falls back to overview', () => {
    expect(tabFromPath('/studio')).toBe('overview');
    expect(tabFromPath('/studio/')).toBe('overview');
    expect(tabFromPath('/studio/index')).toBe('overview');
    expect(tabFromPath('/studio/tasks/')).toBe('tasks');
    expect(tabFromPath('/studio/memory')).toBe('memory');
    expect(tabFromPath('/studio/unknown')).toBe('overview');
    expect(tabFromPath('/studio/tasks/extra')).toBe('overview');
    expect(tabFromPath('/elsewhere')).toBe('overview');
    expect(tabFromPath('/')).toBe('overview');
  });

  it('round-trips every tab through its path', () => {
    expect(STUDIO_TABS).toHaveLength(11);
    expect(STUDIO_TABS).toContain('memory');
    expect(pathForTab('overview')).toBe('/studio');
    for (const tab of STUDIO_TABS) {
      expect(tabFromPath(pathForTab(tab))).toBe(tab);
    }
    expect(pathForTab('memory')).toBe('/studio/memory');
  });

  it('exposes the provided api through useStudio and throws outside a provider', () => {
    const api = makeStudioApi();
    function Probe() {
      const ctx = useStudio();
      return <span>{ctx.tab}</span>;
    }
    renderWithStudio(<Probe />, api);
    expect(screen.getByText('overview')).toBeTruthy();
    cleanup();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow('useStudio must be used inside StudioContext');
    spy.mockRestore();
    expect(StudioContext).toBeTruthy();
  });
});

describe('ui primitives', () => {
  it('renders buttons, icon buttons and badges with variants', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick} variant="primary" size="sm" block className="extra">
          Save
        </Button>
        <IconButton label="Close thing" variant="danger" onClick={onClick}>
          x
        </IconButton>
        <Badge tone="green">Done</Badge>
        <Badge>Plain</Badge>
      </>,
    );
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.getAttribute('type')).toBe('button');
    expect(save.className).toContain('st-btn-primary');
    expect(save.className).toContain('st-btn-sm');
    expect(save.className).toContain('st-btn-block');
    expect(save.className).toContain('extra');
    fireEvent.click(save);

    const icon = screen.getByRole('button', { name: 'Close thing' });
    expect(icon.getAttribute('title')).toBe('Close thing');
    fireEvent.click(icon);
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Done').className).toContain('st-badge-green');
    expect(screen.getByText('Plain').className).toContain('st-badge-neutral');
  });

  it('clamps progress bar values and labels it', () => {
    const { rerender } = render(<ProgressBar value={150} />);
    const bar = screen.getByRole('progressbar', { name: 'Progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    rerender(<ProgressBar value={-8} label="Funding" />);
    expect(screen.getByRole('progressbar', { name: 'Funding' }).getAttribute('aria-valuenow')).toBe('0');
    rerender(<ProgressBar value={42.6} label="Funding" />);
    expect(screen.getByRole('progressbar', { name: 'Funding' }).getAttribute('aria-valuenow')).toBe('43');
  });

  it('renders form field wrappers and converts empty strings to null', () => {
    render(
      <Field label="Name" hint="Shown publicly">
        <Input placeholder="Your name" />
        <Textarea placeholder="Notes" />
        <Select aria-label="Pick one">
          <option value="a">A</option>
        </Select>
      </Field>,
    );
    expect(screen.getByText('Name')).toBeTruthy();
    expect(screen.getByText('Shown publicly')).toBeTruthy();
    expect(screen.getByPlaceholderText('Your name').className).toContain('st-input');
    const area = screen.getByPlaceholderText('Notes') as HTMLTextAreaElement;
    expect(area.className).toContain('st-textarea');
    expect(area.rows).toBe(3);
    expect((screen.getByLabelText('Pick one') as HTMLSelectElement).className).toContain('st-select');
    expect(emptyToNull('')).toBeNull();
    expect(emptyToNull('   ')).toBeNull();
    expect(emptyToNull(' 2026-12-24 ')).toBe('2026-12-24');
  });

  it('segmented control shows counts and reports selection changes', () => {
    const onChange = vi.fn();
    render(
      <Segmented
        label="Filter"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Alpha', count: 2 },
          { value: 'b', label: 'Beta' },
        ]}
      />,
    );
    expect(screen.getByRole('tablist', { name: 'Filter' })).toBeTruthy();
    const alpha = screen.getByRole('tab', { name: /Alpha/ });
    const beta = screen.getByRole('tab', { name: 'Beta' });
    expect(alpha.getAttribute('aria-selected')).toBe('true');
    expect(beta.getAttribute('aria-selected')).toBe('false');
    expect(screen.getByText('2')).toBeTruthy();
    fireEvent.click(beta);
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('tick toggles without bubbling to its row', () => {
    const onChange = vi.fn();
    const rowClick = vi.fn();
    const { rerender } = render(
      <div onClick={rowClick}>
        <Tick checked={false} onChange={onChange} label="Complete task" />
      </div>,
    );
    const tick = screen.getByRole('checkbox', { name: 'Complete task' });
    expect(tick.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(tick);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(rowClick).not.toHaveBeenCalled();
    rerender(
      <div onClick={rowClick}>
        <Tick checked onChange={onChange} label="Complete task" disabled />
      </div>,
    );
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
    expect((screen.getByRole('checkbox') as HTMLButtonElement).disabled).toBe(true);
  });

  it('renders empty states and skeletons', () => {
    render(
      <>
        <EmptyState title="Nothing here" hint="Add something" action={<button type="button">Go</button>} />
        <Skeleton height={20} width="50%" radius={4} />
      </>,
    );
    expect(screen.getByText('Nothing here')).toBeTruthy();
    expect(screen.getByText('Add something')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go' })).toBeTruthy();
  });

  it('modal renders nothing when closed and supports escape, backdrop and close button', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal open={false} title="Hidden" onClose={onClose}>
        body
      </Modal>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <Modal open title="Edit item" description="Some details" onClose={onClose} footer={<button type="button">Footer</button>} wide>
        <p>Body content</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.className).toContain('st-modal-wide');
    expect(screen.getByText('Some details')).toBeTruthy();
    expect(screen.getByText('Body content')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Footer' })).toBeTruthy();

    fireEvent.mouseDown(screen.getByText('Body content'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(dialog.parentElement as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('copies text via the async clipboard API', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('falls back to execCommand when clipboard API is missing or fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn(async () => {
          throw new Error('denied');
        }),
      },
      configurable: true,
    });
    const exec = vi.fn(() => true);
    Object.defineProperty(document, 'execCommand', { value: exec, configurable: true });
    await expect(copyText('fallback')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');

    exec.mockReturnValue(false);
    await expect(copyText('fallback')).resolves.toBe(false);

    Reflect.deleteProperty(navigator, 'clipboard');
    exec.mockImplementation(() => {
      throw new Error('unsupported');
    });
    await expect(copyText('nothing')).resolves.toBe(false);
  });
});
