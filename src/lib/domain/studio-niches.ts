/**
 * Catálogo de nichos do Studio antigo: 17 categorias, 266 nichos
 * (lista entregue a Pabllo em 2026-12-13). É só a estrutura de nichos;
 * o catálogo grande de repositórios fica fora do repo — referência por
 * nicho é registrada manualmente, com licença verificada, e nicho sem
 * referência aparece como lacuna honesta ("sem referência verificada").
 */
export interface StudioNicheCategory { category: string; niches: string[] }

export const STUDIO_NICHE_CATEGORIES: StudioNicheCategory[] = [
  { category: "Beleza e estética", niches: [
    "Barbearia", "Salão de beleza", "Cabeleireiro",
    "Manicure", "Pedicure", "Nail designer",
    "Esmalteria", "Alongamento de unhas", "Lash designer",
    "Designer de sobrancelhas", "Micropigmentação", "Maquiagem",
    "Estética facial/corporal", "Depilação", "Massoterapia",
    "Spa", "Bronzeamento", "Tatuagem",
    "Piercing", "Visagismo", "Trancista",
    "Cosméticos",
  ] },
  { category: "Saúde e bem-estar", niches: [
    "Psicologia", "Psiquiatria", "Odontologia",
    "Ortodontia", "Clínica médica", "Pediatria",
    "Dermatologia", "Oftalmologia", "Ginecologia",
    "Cardiologia", "Fisioterapia", "Nutrição",
    "Fonoaudiologia", "Terapia ocupacional", "Enfermagem",
    "Podologia", "Farmácia", "Laboratório",
    "Clínica de exames", "Óptica", "Clínica multidisciplinar",
    "Serviços de cuidado",
  ] },
  { category: "Alimentação", niches: [
    "Restaurante", "Pizzaria", "Hamburgueria",
    "Lanchonete", "Cafeteria", "Padaria",
    "Confeitaria", "Doceria", "Sorveteria",
    "Açaiteria", "Sushi", "Comida japonesa",
    "Churrascaria", "Bar", "Espetinho",
    "Marmitaria", "Rotisseria", "Buffet",
    "Food truck", "Delivery", "Empório",
    "Bebidas", "Alimentação saudável", "Vegetariano/vegano",
    "Casa de massas", "Restaurante por quilo", "Pastelaria",
    "Tapiocaria", "Hortifruti", "Açougue",
  ] },
  { category: "Automotivo", niches: [
    "Mecânica", "Oficina", "Autoelétrica",
    "Borracharia", "Funilaria", "Pintura",
    "Estética automotiva", "Lava-rápido", "Polimento",
    "Envelopamento", "Vidraçaria automotiva", "Pneus",
    "Alinhamento", "Guincho", "Peças",
    "Concessionária", "Revenda", "Motopeças",
    "Oficina de motos", "Bicicletas", "Locadora",
  ] },
  { category: "Serviços profissionais", niches: [
    "Advocacia", "Contabilidade", "Consultoria",
    "Arquitetura", "Engenharia", "Design de interiores",
    "Corretagem de seguros", "Tradução", "Assessoria",
    "Despachante", "Recrutamento", "Auditoria",
    "Administração de empresas",
  ] },
  { category: "Construção e residencial", niches: [
    "Eletricista", "Encanador", "Pedreiro",
    "Pintor", "Gesseiro", "Serralheiro",
    "Marceneiro", "Vidraceiro", "Chaveiro",
    "Dedetização", "Limpeza", "Jardinagem",
    "Paisagismo", "Ar-condicionado", "Energia solar",
    "Câmeras", "Manutenção", "Impermeabilização",
    "Reformas", "Telhados", "Piscinas",
    "Móveis planejados", "Automação residencial",
  ] },
  { category: "Comércio", niches: [
    "Roupas", "Moda masculina", "Moda feminina",
    "Moda infantil", "Calçados", "Acessórios",
    "Joias", "Semijoias", "Perfumaria",
    "Papelaria", "Presentes", "Brinquedos",
    "Eletrônicos", "Celulares", "Informática",
    "Móveis", "Decoração", "Materiais de construção",
    "Supermercado", "Conveniência", "Floricultura",
    "Ótica", "Brechó", "Utilidades",
    "Produtos naturais", "Artesanato",
  ] },
  { category: "Pets", niches: [
    "Pet shop", "Banho e tosa", "Clínica veterinária",
    "Hospital veterinário", "Adestramento", "Hotel para pets",
    "Creche pet", "Produtos pet", "Dog walker",
    "Transporte pet",
  ] },
  { category: "Fitness e esportes", niches: [
    "Academia", "Personal trainer", "Pilates",
    "Yoga", "Crossfit", "Artes marciais",
    "Dança", "Futebol", "Natação",
    "Estúdio funcional", "Corrida", "Ciclismo",
    "Clube esportivo", "Quadras", "Treinador",
  ] },
  { category: "Educação", niches: [
    "Escola", "Creche", "Reforço escolar",
    "Professor particular", "Idiomas", "Música",
    "Cursos livres", "Cursos profissionalizantes", "Escola de dança",
    "Mentoria educacional", "Autoescola", "Ensino digital",
  ] },
  { category: "Imobiliário", niches: [
    "Imobiliária", "Corretor", "Construtora",
    "Incorporadora", "Administração de imóveis", "Aluguel por temporada",
    "Lançamento imobiliário", "Condomínio", "Avaliação imobiliária",
  ] },
  { category: "Eventos e entretenimento", niches: [
    "Fotógrafo", "Videomaker", "DJ",
    "Músico", "Banda", "Cerimonialista",
    "Decoração de festas", "Buffet de festas", "Salão de festas",
    "Casamento", "Eventos corporativos", "Locação de equipamentos",
    "Iluminação", "Audiovisual", "Espaço infantil",
  ] },
  { category: "Tecnologia e criativos", niches: [
    "Agência digital", "Desenvolvedor", "Designer",
    "Social media", "Gestor de tráfego", "Copywriter",
    "Produtor de conteúdo", "Software house", "Assistência técnica",
    "Informática", "Consultoria TI", "Segurança eletrônica",
    "Gráfica", "Comunicação visual",
  ] },
  { category: "Turismo e hospitalidade", niches: [
    "Hotel", "Pousada", "Hostel",
    "Resort", "Guia turístico", "Agência de viagens",
    "Transporte turístico", "Experiências", "Aluguel de temporada",
  ] },
  { category: "Indústria e B2B", niches: [
    "Fabricante", "Distribuidora", "Atacado",
    "Metalúrgica", "Transportadora", "Logística",
    "Limpeza industrial", "Manutenção industrial", "Equipamentos",
    "Terceirização",
  ] },
  { category: "Infoprodutos", niches: [
    "E-book", "Curso online", "Mentoria",
    "Comunidade", "Assinatura", "Workshop",
    "Evento online", "Templates", "Software digital",
  ] },
  { category: "Outros", niches: [
    "ONG", "Associação", "Igreja / comunidade",
    "Profissional autônomo", "Serviço local", "Outro / criar nicho",
  ] },
];

export const STUDIO_NICHES: string[] = STUDIO_NICHE_CATEGORIES.flatMap((c) => c.niches);

/** Chave comparável de nicho: minúsculas, sem acento, espaços únicos. */
export function nicheKey(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

/** Categoria do catálogo para um nicho (ex.: vindo do lead), ou null. */
export function categoryForNiche(niche: string | null | undefined): string | null {
  if (!niche?.trim()) return null;
  const key = nicheKey(niche);
  for (const c of STUDIO_NICHE_CATEGORIES) {
    if (c.niches.some((n) => nicheKey(n) === key)) return c.category;
  }
  return null;
}

/** Nome canônico do catálogo para um nicho digitado/lead, ou o próprio texto. */
export function canonicalNiche(niche: string | null | undefined): string {
  if (!niche?.trim()) return "";
  const key = nicheKey(niche);
  for (const c of STUDIO_NICHE_CATEGORIES) {
    const found = c.niches.find((n) => nicheKey(n) === key);
    if (found) return found;
  }
  return niche.trim();
}
