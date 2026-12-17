import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar';
import { loadConfig, __resetConfigForTests } from '@/config/runtime';
import i18n from '@/i18n';

const { mockJobs, mockHidden } = vi.hoisted(() => ({
  mockJobs: vi.fn(() => ({ data: [], isLoading: false, isError: false })),
  mockHidden: vi.fn(() => Promise.resolve([])),
}));

vi.mock('@/features/activity/hooks/useOrthancJobs', () => ({
  useOrthancJobs: () => mockJobs(),
}));

vi.mock('@/api/hidden-jobs', () => ({
  hiddenJobsApi: { list: mockHidden, hide: vi.fn(), show: vi.fn() },
}));

function moveJob(id: string, state: 'Success' | 'Failure' | 'Running') {
  return {
    ID: id,
    Type: 'DicomMoveScu',
    State: state,
    Progress: state === 'Running' ? 10 : 100,
    CreationTime: '20261217T100000',
    ErrorDescription: state === 'Failure' ? 'Error in the network protocol' : 'Success',
    Content: {
      RemoteAet: 'ARCHIVE',
      TargetAet: 'EE2003536EAS',
      Details: [{ DimseErrorStatus: state === 'Failure' ? 0xa801 : 0 }],
    },
  };
}

function renderSidebar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AppSidebar', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockJobs.mockReturnValue({ data: [], isLoading: false, isError: false });
    mockHidden.mockResolvedValue([]);
    await i18n.changeLanguage('de');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__OE3_CONFIG__ = {
      orthancUrl: '',
      authMode: 'none',
      features: { enableMwlBroker: false },
    };
    __resetConfigForTests();
    loadConfig();
  });

  afterEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (window as any).__OE3_CONFIG__;
    __resetConfigForTests();
  });

  it('führt Remote-Quellen und Kopieraufträge als eigene Hauptpunkte', () => {
    renderSidebar();

    for (const name of [/remote-quellen/i, /kopieraufträge/i]) {
      const links = screen.getAllByRole('link', { name });
      expect(links).toHaveLength(1);
      // kein Unterpunkt, sondern ein Eintrag der Hauptliste
      expect(links[0].closest('[data-sidebar="menu-sub"]')).toBeNull();
      expect(links[0].closest('[data-sidebar="menu"]')).not.toBeNull();
    }
  });

  it('sortiert beide Punkte zwischen „Hochladen“ und „Aktivität“', () => {
    renderSidebar();

    const links = screen.getAllByRole('link');
    const index = (name: RegExp) => links.findIndex((link) => name.test(link.textContent ?? ''));
    const upload = index(/^hochladen$/i);
    const remoteSources = index(/^remote-quellen$/i);
    const copyJobs = index(/^kopieraufträge$/i);
    const activity = index(/^aktivität$/i);

    expect(upload).toBeGreaterThanOrEqual(0);
    expect(remoteSources).toBe(upload + 1);
    expect(copyJobs).toBe(upload + 2);
    expect(activity).toBeGreaterThan(copyJobs);
  });

  it('sortiert „Hochladen“ hinter die Studienliste', () => {
    renderSidebar();

    const links = screen.getAllByRole('link');
    const studies = links.findIndex((link) => /^studien$/i.test(link.textContent ?? ''));
    const upload = links.findIndex((link) => /^hochladen$/i.test(link.textContent ?? ''));

    expect(studies).toBeGreaterThanOrEqual(0);
    expect(upload).toBeGreaterThan(studies);
  });

  it('zählt einen sichtbaren fehlgeschlagenen Auftrag als rote Zahl', async () => {
    mockJobs.mockReturnValue({ data: [moveJob('job-1', 'Failure')], isLoading: false, isError: false });
    renderSidebar();

    const badge = await screen.findByLabelText(/1 fehlgeschlagen/i);
    expect(badge).toHaveTextContent('1');
    expect(badge).toHaveClass('text-destructive');
  });

  it('zählt ausgeblendete Aufträge nicht mit', async () => {
    mockJobs.mockReturnValue({ data: [moveJob('job-1', 'Failure')], isLoading: false, isError: false });
    mockHidden.mockResolvedValue(['job-1']);
    renderSidebar();

    await waitFor(() => expect(mockHidden).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByLabelText(/fehlgeschlagen/i)).not.toBeInTheDocument());
  });

  it('zeigt laufende Aufträge blau statt rot', async () => {
    mockJobs.mockReturnValue({ data: [moveJob('job-1', 'Running')], isLoading: false, isError: false });
    renderSidebar();

    const badge = await screen.findByLabelText(/1 läuft/i);
    expect(badge).toHaveTextContent('1');
    expect(badge).toHaveClass('text-primary');
  });
});
