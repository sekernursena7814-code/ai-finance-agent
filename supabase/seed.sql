-- Default Turkish Financial Categories (Global System Seed)
insert into public.categories (user_id, slug, name_tr, kind, color, is_essential) values
  (null, 'salary', 'Maaş / Gelir', 'income', '#10B981', true),
  (null, 'housing', 'Konut / Kira', 'expense', '#1E3A8A', true),
  (null, 'utilities', 'Faturalar', 'expense', '#2563EB', true),
  (null, 'groceries', 'Market / Gıda', 'expense', '#0EA5E9', true),
  (null, 'dining', 'Restoran / Dışarıda Yemek', 'expense', '#F59E0B', false),
  (null, 'transport', 'Ulaşım', 'expense', '#6366F1', true),
  (null, 'health', 'Sağlık', 'expense', '#EF4444', true),
  (null, 'education', 'Eğitim', 'expense', '#8B5CF6', true),
  (null, 'family', 'Çocuk / Aile', 'expense', '#EC4899', true),
  (null, 'clothing', 'Giyim / Kişisel Bakım', 'expense', '#14B8A6', false),
  (null, 'entertainment', 'Eğlence', 'expense', '#F97316', false),
  (null, 'subscriptions', 'Abonelikler', 'expense', '#A855F7', false),
  (null, 'debt', 'Borç / Kredi Ödemesi', 'debt_payment', '#DC2626', true),
  (null, 'savings', 'Tasarruf / Birikim', 'saving', '#059669', false),
  (null, 'tax', 'Vergi / Resmi Ödeme', 'expense', '#475569', true),
  (null, 'other', 'Diğer', 'expense', '#64748B', false)
on conflict do nothing;
