import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { StatusLine } from '../../src/ui';

it('renders nothing without a note', () => {
  const { container } = render(<StatusLine note={null} />);
  expect(container).toBeEmptyDOMElement();
});

it('the status role holds only the sentence, for a success and for an error', () => {
  const { rerender } = render(<StatusLine note={{ text: 'Đã bán 2 H₂O: +4 Xu', ok: true }} />);
  expect(screen.getByRole('status')).toHaveTextContent(/^Đã bán 2 H₂O: \+4 Xu$/);
  rerender(<StatusLine note={{ text: 'Có lỗi, thử lại.', ok: false }} />);
  expect(screen.getByRole('status')).toHaveTextContent(/^Có lỗi, thử lại\.$/);
  // The "!" mark is decoration, outside the status.
  expect(screen.getByText('!')).toHaveAttribute('aria-hidden', 'true');
});
