import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import TargetsDialog from './TargetsDialog';
import '@/i18n';

const TARGETS = [
  { aet: 'AAA', label: 'Alpha' },
  { aet: 'BBB', label: 'Beta' },
];

function renderDialog(targets = TARGETS) {
  const onSave = vi.fn();
  render(<TargetsDialog open onOpenChange={() => {}} targets={targets} onSave={onSave} />);
  return { onSave };
}

function rowFor(text: string): HTMLElement {
  const row = screen.getByText(text).closest('li');
  if (!row) throw new Error(`row for ${text} not found`);
  return row;
}

const editButton = (row: HTMLElement, aet: string) =>
  within(row).getByRole('button', { name: new RegExp(`edit ${aet}|${aet} bearbeiten`, 'i') });

const applyButton = (row: HTMLElement) =>
  within(row).getByRole('button', { name: /^(apply|übernehmen)$/i });

const cancelButton = (row: HTMLElement) =>
  within(row).getByRole('button', { name: /^(cancel|abbrechen)$/i });

const saveButton = () => screen.getByRole('button', { name: /^(save|speichern)$/i });

describe('TargetsDialog', () => {
  it('bearbeitet Bezeichnung und AET eines vorhandenen Ziels', () => {
    const { onSave } = renderDialog();
    const row = rowFor('Alpha');
    fireEvent.click(editButton(row, 'AAA'));

    const [aetInput, labelInput] = within(row).getAllByRole('textbox');
    fireEvent.change(aetInput, { target: { value: 'CCC' } });
    fireEvent.change(labelInput, { target: { value: 'Gamma' } });
    fireEvent.click(applyButton(row));

    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledWith([
      { aet: 'CCC', label: 'Gamma' },
      { aet: 'BBB', label: 'Beta' },
    ]);
  });

  it('nimmt die Bezeichnung beim Bearbeiten in die Liste auf', () => {
    const { onSave } = renderDialog();
    const row = rowFor('Alpha');
    fireEvent.click(editButton(row, 'AAA'));

    const [, labelInput] = within(row).getAllByRole('textbox');
    fireEvent.change(labelInput, { target: { value: 'Alpha neu' } });
    fireEvent.click(applyButton(row));

    expect(screen.getByText('Alpha neu')).toBeInTheDocument();
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledWith([
      { aet: 'AAA', label: 'Alpha neu' },
      { aet: 'BBB', label: 'Beta' },
    ]);
  });

  it('lehnt einen doppelten AET beim Bearbeiten ab', () => {
    const { onSave } = renderDialog();
    const row = rowFor('Alpha');
    fireEvent.click(editButton(row, 'AAA'));

    const [aetInput] = within(row).getAllByRole('textbox');
    fireEvent.change(aetInput, { target: { value: 'BBB' } });
    fireEvent.click(applyButton(row));

    expect(within(row).getByText(/already exists|gibt es schon/i)).toBeInTheDocument();
    // weiter im Bearbeiten-Modus, die Liste bleibt unverändert
    expect(within(row).getAllByRole('textbox')).toHaveLength(2);
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledWith(TARGETS);
  });

  it('lehnt einen zu langen AET beim Bearbeiten ab', () => {
    renderDialog();
    const row = rowFor('Alpha');
    fireEvent.click(editButton(row, 'AAA'));

    const [aetInput] = within(row).getAllByRole('textbox');
    fireEvent.change(aetInput, { target: { value: 'A'.repeat(17) } });
    fireEvent.click(applyButton(row));

    expect(within(row).getByText(/at most 16|höchstens 16/i)).toBeInTheDocument();
  });

  it('verwirft Änderungen beim Abbrechen', () => {
    const { onSave } = renderDialog();
    const row = rowFor('Alpha');
    fireEvent.click(editButton(row, 'AAA'));

    const [, labelInput] = within(row).getAllByRole('textbox');
    fireEvent.change(labelInput, { target: { value: 'Verworfen' } });
    fireEvent.click(cancelButton(row));

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledWith(TARGETS);
  });
});
