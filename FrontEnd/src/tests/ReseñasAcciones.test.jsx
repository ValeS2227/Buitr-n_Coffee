import { render, screen, fireEvent } from '@testing-library/react';
import Reseñas from '../Reseñas';

describe('Reseñas — Enviar y Aprobación', () => {
  const mockEnviar = jest.fn();
  const mockAprobar = jest.fn();
  const mockRechazar = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('debe permitir escribir en el campo de comentario', () => {
    render(<Reseñas />);
    const campoComentario = screen.getByLabelText(/tu comentario/i);
    fireEvent.change(campoComentario, { target: { value: 'Un comentario de prueba' } });
    expect(campoComentario.value).toBe('Un comentario de prueba');
  });

  it('debe mostrar botón "Enviar Reseña"', () => {
    render(<Reseñas onEnviarReseña={mockEnviar} />);
    expect(screen.getByText(/enviar reseña/i)).toBeInTheDocument();
  });

  it('ejecuta la función de envío al hacer clic en "Enviar Reseña"', () => {
    render(<Reseñas onEnviarReseña={mockEnviar} />);
    fireEvent.click(screen.getByText(/enviar reseña/i));
    expect(mockEnviar).toHaveBeenCalledTimes(1);
  });

  it('muestra mensaje de confirmación tras enviar reseña exitosamente', () => {
    render(<Reseñas mensajeExito="¡Tu reseña fue enviada y está pendiente de aprobación!" />);
    expect(screen.getByText(/¡tu reseña fue enviada/i)).toBeInTheDocument();
  });

  it('debe mostrar botón "Aprobar" solo cuando es administrador', () => {
    render(<Reseñas esAdministrador={true} />);
    expect(screen.getByText(/aprobar/i)).toBeInTheDocument();
  });

  it('debe mostrar botón "Rechazar" solo cuando es administrador', () => {
    render(<Reseñas esAdministrador={true} />);
    expect(screen.getByText(/rechazar/i)).toBeInTheDocument();
  });

  it('NO muestra botones de Aprobar/Rechazar para usuarios normales', () => {
    render(<Reseñas esAdministrador={false} />);
    expect(screen.queryByText(/aprobar/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/rechazar/i)).not.toBeInTheDocument();
  });

  it('ejecuta función aprobarReseña al hacer clic en Aprobar', () => {
    render(<Reseñas esAdministrador={true} onAprobar={mockAprobar} />);
    fireEvent.click(screen.getByText(/aprobar/i));
    expect(mockAprobar).toHaveBeenCalledTimes(1);
  });

  it('ejecuta función rechazarReseña al hacer clic en Rechazar', () => {
    render(<Reseñas esAdministrador={true} onRechazar={mockRechazar} />);
    fireEvent.click(screen.getByText(/rechazar/i));
    expect(mockRechazar).toHaveBeenCalledTimes(1);
  });

  it('muestra mensaje "Reseña aprobada" tras aceptar por administrador', () => {
    render(<Reseñas esAdministrador={true} estado="aprobada" />);
    expect(screen.getByText(/aprobada/i)).toBeInTheDocument();
  });

  it('muestra mensaje "Reseña rechazada" tras rechazo por administrador', () => {
    render(<Reseñas esAdministrador={true} estado="rechazada" />);
    expect(screen.getByText(/rechazada/i)).toBeInTheDocument();
  });

  it('muestra etiqueta "Pendiente" cuando la reseña está en revisión', () => {
    render(<Reseñas esAdministrador={true} estado="pendiente" />);
    expect(screen.getByText(/pendiente/i)).toBeInTheDocument();
  });
});
