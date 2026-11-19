INSERT INTO public.barbershop_settings (
  name, slogan, address, phone, whatsapp, instagram, opening_hours,
  theme_preset, primary_color, secondary_color, hero_banner_url
)
SELECT
  'BarberPro Studio',
  'Tradição, precisão e atendimento personalizado. Agende seu horário em segundos.',
  'Av. Principal, 1200 - Centro',
  '(85) 3333-0000',
  '5585999999999',
  '@barberprostudio',
  'Seg a Sáb: 09h às 21h',
  'classic_gold',
  '#d4af37',
  '#13151c',
  'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1400&q=80'
WHERE NOT EXISTS (SELECT 1 FROM public.barbershop_settings);

INSERT INTO public.services (name, description, price, duration_minutes, image_url, active)
VALUES
  (
    'Corte Degradê / Fade',
    'Corte completo na tesoura e máquina com acabamento navalhado e finalização.',
    45.00, 45,
    'https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=600&q=80',
    TRUE
  ),
  (
    'Barboterapia com Toalha Quente',
    'Vapor de ozônio, toalha quente aromática, óleo hidratante e navalha.',
    40.00, 35,
    'https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=600&q=80',
    TRUE
  ),
  (
    'Combo Completo (Corte + Barba)',
    'Experiência completa de corte estilizado e barboterapia relaxante.',
    75.00, 75,
    'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=600&q=80',
    TRUE
  );

INSERT INTO public.products (name, category, description, price, stock_qty, min_stock_alert, image_url, active)
VALUES
  (
    'Pomada Modeladora Matte 120g',
    'Cabelo',
    'Fixação forte com efeito seco natural sem deixar resíduos.',
    45.00, 15, 3,
    'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?auto=format&fit=crop&w=500&q=80',
    TRUE
  ),
  (
    'Óleo Hidratante para Barba 30ml',
    'Barba',
    'Blend de óleos essenciais para maciez e brilho saudável dos fios.',
    38.00, 12, 3,
    'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=500&q=80',
    TRUE
  ),
  (
    'Balm Pós-Barba Refrescante',
    'Barba',
    'Acalma a pele após o barbear e evita foliculite.',
    42.00, 10, 3,
    'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=500&q=80',
    TRUE
  );
