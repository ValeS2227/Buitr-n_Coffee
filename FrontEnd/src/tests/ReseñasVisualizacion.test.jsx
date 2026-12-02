import { render, screen } from '@testing-library/react';
import Reseñas from '../Reseñas';

describe('Reseñas — Visualización', () => {

  it('debe mostrar el título "Reseñas del Producto"', () => {
    render(<Reseñas />);
    expect(screen.getByText(/reseñas del producto/i)).toBeInTheDocument();
  });

  it('debe mostrar mensaje cuando no hay reseñas registradas', () => {
    render(<Reseñas reseñas={[]} />);
    expect(screen.getByText(/no hay reseñas aún/i)).toBeInTheDocument();
  });

  it('debe mostrar el nombre del autor en cada reseña', () => {
    const listaReseñas = [
      { ID_Reseña: 1, Nombre_usuario: 'María López', Comentario: '¡Excelente café!', Calificacion: 5 }
    ];
    render(<Reseñas reseñas={listaReseñas} />);
    expect(screen.getByText('María López')).toBeInTheDocument();
  });

  it('debe mostrar el comentario escrito por el usuario', () => {
    const listaReseñas = [
      { ID_Reseña: 1, Nombre_usuario: 'Juan Pérez', Comentario: 'Muy buen aroma y sabor', Calificacion: 4 }
    ];
    render(<Reseñas reseñas={listaReseñas} />);
    expect(screen.getByText('Muy buen aroma y sabor')).toBeInTheDocument();
  });

  it('debe mostrar la calificación en estrellas visible', () => {
    const listaReseñas = [
      { ID_Reseña: 1, Nombre_usuario: 'Ana Gómez', Comentario: 'Recomendado', Calificacion: 5 }
    ];
    render(<Reseñas reseñas={listaReseñas} />);
    const estrellas = screen.getAllByText(/★/i);
    expect(estrellas.length).toBeGreaterThanOrEqual(5);
  });

  it('debe mostrar el formulario para escribir una nueva reseña', () => {
    render(<Reseñas />);
    expect(screen.getByText(/escribir tu reseña/i)).toBeInTheDocument();
  });

  it('debe mostrar campo para ingresar el comentario', () => {
    render(<Reseñas />);
    expect(screen.getByLabelText(/tu comentario/i)).toBeInTheDocument();
  });

  it('debe mostrar selector para elegir calificación de 1 a 5 estrellas', () => {
    render(<Reseñas />);
    expect(screen.getByLabelText(/calificación/i)).toBeInTheDocument();
  });
});
