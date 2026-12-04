'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PageLayout, PageHeader } from "@/components/ui/page-layout";
import { useAuthenticatedApi } from '@/frontend/auth/hooks/useAuthenticatedApi';
import { Loader2, MessageCircle, HelpCircle, Search, Phone } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SupportChat } from '@/frontend/support/components/support-chat';
import { filterFaqs, SUPPORT_WHATSAPP_MESSAGE, supportWhatsAppUrl } from '@/frontend/support/support-links';

interface FAQ {
    id: string;
    question: string;
    answer: string;
    category?: string;
}

export default function SupportPage() {
    const api = useAuthenticatedApi();
    const [faqs, setFaqs] = useState<FAQ[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [query, setQuery] = useState('');
    const searchParams = useSearchParams();
    const whatsapp = supportWhatsAppUrl(SUPPORT_WHATSAPP_MESSAGE);
    const filtered = filterFaqs(faqs, query);

    useEffect(() => {
        const fetchFAQs = async () => {
            try {
                setIsLoading(true);
                const response = await api.get('/support/faqs');
                if (response.data.success) {
                    setFaqs(response.data.data);
                } else {
                    toast.error('Erro ao carregar FAQs');
                }
            } catch (error) {
                console.error('Error fetching FAQs:', error);
                toast.error('Erro ao carregar FAQs');
            } finally {
                setIsLoading(false);
            }
        };

        fetchFAQs();
        // api helper identity changes on render; the FAQ request is intentionally one-time.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <PageLayout
            header={
                <PageHeader
                    title="Suporte"
                    subtitle='Tire suas dúvidas com nossa IA ou consulte as perguntas frequentes'
                />
            }
        >
            {whatsapp && (
                <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-surface sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div>
                        <p className="font-medium">Prefere falar com uma pessoa?</p>
                        <p className="text-sm text-muted-foreground">Nossa equipe atende pelo WhatsApp.</p>
                    </div>
                    <Button asChild>
                        <a href={whatsapp} target="_blank" rel="noopener noreferrer">
                            <Phone className="size-4" /> Falar no WhatsApp
                        </a>
                    </Button>
                </div>
            )}

            <Tabs defaultValue={searchParams.get('tab') === 'faq' ? 'faq' : 'chat'} className="w-full">
                <TabsList className="mb-6 grid h-auto w-full grid-cols-2 rounded-xl bg-muted/70 p-1">
                    <TabsTrigger value="chat" className="flex min-h-10 items-center gap-2 rounded-lg">
                        <MessageCircle className="size-4" />
                        Chat com IA
                    </TabsTrigger>
                    <TabsTrigger value="faq" className="flex min-h-10 items-center gap-2 rounded-lg">
                        <HelpCircle className="size-4" />
                        Perguntas Frequentes
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="chat">
                    <SupportChat />
                </TabsContent>

                <TabsContent value="faq">
                    <div className="relative mb-4">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Buscar nas perguntas frequentes"
                            aria-label="Buscar nas perguntas frequentes"
                            className="h-11 rounded-xl border-border/80 bg-card pl-9"
                        />
                    </div>
                    {isLoading ? (
                        <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border border-border/70 bg-card">
                            <Loader2 className="size-7 animate-spin text-primary" />
                            <p className="text-sm text-muted-foreground">Carregando perguntas frequentes</p>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="text-center py-10 text-muted-foreground" role="status">
                            <p>Nenhuma pergunta encontrada{query.trim() ? ` para “${query.trim()}”` : ''}.</p>
                            <p className="mt-1 text-sm">
                                Tente outras palavras, pergunte no Chat com IA
                                {whatsapp ? ' ou fale com a gente no WhatsApp' : ''}.
                            </p>
                        </div>
                    ) : (
                        <Accordion type="single" collapsible className="w-full overflow-hidden rounded-2xl border border-border/80 bg-card px-4 shadow-surface sm:px-5">
                            {filtered.map((item) => (
                                <AccordionItem key={item.id} value={item.id}>
                                    <AccordionTrigger className="text-left">
                                        {item.question}
                                    </AccordionTrigger>
                                    <AccordionContent>
                                        {item.answer}
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    )}
                </TabsContent>
            </Tabs>
        </PageLayout>
    );
}