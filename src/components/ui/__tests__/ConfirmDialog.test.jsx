// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ConfirmDialog, { ConfirmProvider, useConfirm } from '../ConfirmDialog';

describe('ConfirmDialog (controlado)', () => {
  afterEach(() => cleanup());

  test('no se muestra cuando isOpen es false', () => {
    render(
      <ConfirmDialog
        isOpen={false}
        title="¿Confirmar acción?"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('se muestra con rol dialog, aria-modal y aria-labelledby asociado al título', () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Eliminar elemento?"
        message="Esta acción no se puede deshacer."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const labelledBy = dialog.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();

    const titleEl = screen.getByText('¿Eliminar elemento?');
    expect(titleEl.id).toBe(labelledBy);
    expect(screen.getByText('Esta acción no se puede deshacer.')).toBeTruthy();
  });

  test('enfoca inicialmente el botón de confirmar', () => {
    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Continuar?"
        confirmLabel="Aceptar"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const confirmBtn = screen.getByRole('button', { name: 'Aceptar' });
    expect(document.activeElement).toBe(confirmBtn);
  });

  test('al pulsar el botón de confirmar se llama a onConfirm', () => {
    const handleConfirm = vi.fn();
    const handleCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Continuar?"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(handleCancel).not.toHaveBeenCalled();
  });

  test('al pulsar el botón de cancelar se llama a onCancel', () => {
    const handleConfirm = vi.fn();
    const handleCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Continuar?"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(handleCancel).toHaveBeenCalledTimes(1);
    expect(handleConfirm).not.toHaveBeenCalled();
  });

  test('al pulsar en el fondo se llama a onCancel, pero no al pulsar en la tarjeta', () => {
    const handleConfirm = vi.fn();
    const handleCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Continuar?"
        message="Detalles"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    const titleEl = screen.getByText('¿Continuar?');
    fireEvent.click(titleEl);
    expect(handleCancel).not.toHaveBeenCalled();

    const dialogBackdrop = screen.getByRole('dialog');
    fireEvent.click(dialogBackdrop);
    expect(handleCancel).toHaveBeenCalledTimes(1);
  });

  test('al pulsar Escape se llama a onCancel', () => {
    const handleConfirm = vi.fn();
    const handleCancel = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        title="¿Continuar?"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleCancel).toHaveBeenCalledTimes(1);
    expect(handleConfirm).not.toHaveBeenCalled();
  });

  test('hideCancel oculta el botón de cancelar y hace que Escape y fondo llamen a onConfirm', () => {
    const handleConfirm = vi.fn();
    const handleCancel = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        isOpen={true}
        title="Aviso informativo"
        hideCancel={true}
        confirmLabel="Entendido"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
    const confirmBtn = screen.getByRole('button', { name: 'Entendido' });
    expect(confirmBtn).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleConfirm).toHaveBeenCalledTimes(1);
    expect(handleCancel).not.toHaveBeenCalled();

    rerender(
      <ConfirmDialog
        isOpen={true}
        title="Aviso informativo"
        hideCancel={true}
        confirmLabel="Entendido"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    );

    const dialogBackdrop = screen.getByRole('dialog');
    fireEvent.click(dialogBackdrop);
    expect(handleConfirm).toHaveBeenCalledTimes(2);
    expect(handleCancel).not.toHaveBeenCalled();
  });

  test('aplica los estilos según el tone especificado', () => {
    const { rerender } = render(
      <ConfirmDialog
        isOpen={true}
        title="Peligro"
        tone="danger"
        confirmLabel="Eliminar"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    let confirmBtn = screen.getByRole('button', { name: 'Eliminar' });
    expect(confirmBtn.className).toContain('bg-red-500/15');
    expect(confirmBtn.className).toContain('text-red-400');

    rerender(
      <ConfirmDialog
        isOpen={true}
        title="Normal"
        tone="default"
        confirmLabel="Aceptar"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    confirmBtn = screen.getByRole('button', { name: 'Aceptar' });
    expect(confirmBtn.className).toContain('bg-accent');
    expect(confirmBtn.className).toContain('text-black');
  });
});

describe('ConfirmProvider y useConfirm', () => {
  afterEach(() => cleanup());

  const TestConsumer = ({ onResult, options }) => {
    const confirm = useConfirm();
    return (
      <button
        type="button"
        onClick={async () => {
          const res = await confirm(options);
          onResult(res);
        }}
      >
        Disparar
      </button>
    );
  };

  test('confirmar resuelve true', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TestConsumer
          onResult={onResult}
          options={{ title: '¿Confirmar?', confirmLabel: 'Sí, seguro' }}
        />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disparar' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sí, seguro' }));
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(true);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('cancelar resuelve false', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TestConsumer
          onResult={onResult}
          options={{ title: '¿Confirmar?', cancelLabel: 'No, descartar' }}
        />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disparar' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'No, descartar' }));
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(false);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('Escape resuelve false', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TestConsumer
          onResult={onResult}
          options={{ title: '¿Confirmar con escape?' }}
        />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disparar' }));
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(false);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('clic en el fondo resuelve false', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TestConsumer
          onResult={onResult}
          options={{ title: '¿Confirmar con fondo?' }}
        />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disparar' }));
    const backdrop = screen.getByRole('dialog');
    fireEvent.click(backdrop);

    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(false);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('hideCancel oculta el segundo botón y resuelve true al confirmar', async () => {
    const onResult = vi.fn();
    render(
      <ConfirmProvider>
        <TestConsumer
          onResult={onResult}
          options={{ title: 'Aviso único', hideCancel: true, confirmLabel: 'Entendido' }}
        />
      </ConfirmProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Disparar' }));
    expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(true);
    });
  });
});

describe('useConfirm sin proveedor (degradación a window.confirm)', () => {
  afterEach(() => cleanup());

  const IsolatedConsumer = ({ onResult, options }) => {
    const confirm = useConfirm();
    return (
      <button
        type="button"
        onClick={async () => {
          const res = await confirm(options);
          onResult(res);
        }}
      >
        Lanzar
      </button>
    );
  };

  test('usa window.confirm y resuelve true cuando se acepta', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const onResult = vi.fn();

    render(
      <IsolatedConsumer
        onResult={onResult}
        options={{ title: '¿Eliminar?', message: 'Se borrará todo' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lanzar' }));

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith('¿Eliminar?\nSe borrará todo');
      expect(onResult).toHaveBeenCalledWith(true);
    });

    confirmSpy.mockRestore();
  });

  test('usa window.confirm y resuelve false cuando se cancela', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onResult = vi.fn();

    render(
      <IsolatedConsumer
        onResult={onResult}
        options={{ title: '¿Proceder?' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lanzar' }));

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith('¿Proceder?');
      expect(onResult).toHaveBeenCalledWith(false);
    });

    confirmSpy.mockRestore();
  });
});
