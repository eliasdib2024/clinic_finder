// pager.test.jsx – the page buttons follow the server's pagination metadata and ask for the page clicked.
import { describe, test, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Pager } from '../../src/components/ui/misc';

const meta = (page, totalPages, total = totalPages * 10, pageSize = 10) => ({
  page, pageSize, limit: pageSize, total, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1,
});

describe('Pager', () => {
  afterEach(cleanup);
  test('nothing for one page or no metadata', () => {
    const { container, rerender } = render(<Pager pagination={meta(1, 1)} onChange={() => {}} />);
    expect(container.innerHTML).toBe('');
    rerender(<Pager pagination={undefined} onChange={() => {}} />);
    expect(container.innerHTML).toBe('');
    rerender(<Pager pagination={meta(1, 0, 0)} onChange={() => {}} />);   // nothing matched
    expect(container.innerHTML).toBe('');
  });

  test('first, last and the pages around the current one; the range shown', () => {
    render(<Pager pagination={meta(5, 10, 95)} onChange={() => {}} />);
    const numbers = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /^\d+$/.test(t));
    expect(numbers).toEqual(['1', '4', '5', '6', '10']);
    expect(screen.getByRole('button', { name: '5' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('41–50 of 95')).toBeInTheDocument();
  });

  test('the last page shows the real end of the range', () => {
    render(<Pager pagination={meta(10, 10, 95)} onChange={() => {}} />);
    expect(screen.getByText('91–95 of 95')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled();
  });

  test('clicks ask for the right page', () => {
    const onChange = vi.fn();
    render(<Pager pagination={meta(2, 3)} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([3, 1, 3]);
  });

  test('previous is disabled on the first page', () => {
    render(<Pager pagination={meta(1, 3)} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });
});
