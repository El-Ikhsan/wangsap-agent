import {
  type ChainClassifier,
  type Clock,
  decideRsvpTransition,
  type InvitationStore,
  intentToRsvp,
  isAwaitingRsvp,
  looksLikeQuestion,
  type Uuid,
} from '@recap/core';

export interface InboundMessage {
  messageId: Uuid;
  botId: Uuid;
  contactId: Uuid;
  text: string;
}

export type InboundOutcome =
  | { kind: 'no_active_invitation' }
  | { kind: 'updated'; invitationId: Uuid; to: string; routeToReply: boolean }
  | { kind: 'unchanged'; invitationId: Uuid; routeToReply: boolean }
  | { kind: 'needs_review'; invitationId: Uuid; reason: string }
  | { kind: 'route_to_reply'; invitationId: Uuid };

export interface InboundServiceDeps {
  invitations: Pick<InvitationStore, 'findActive' | 'applyRsvpChange' | 'markNeedsReview'>;
  classifier: ChainClassifier;
  clock: Clock;
  /** Ambang keyakinan untuk mengubah status otomatis (dari app_settings). */
  minConfidence: () => number | Promise<number>;
}

/**
 * Use case utama: pesan masuk → klasifikasi → transisi status → (opsional) balasan.
 * Dipanggil oleh worker; tidak bergantung pada WhatsApp, MCP, atau DB.
 */
export class InboundService {
  constructor(private readonly deps: InboundServiceDeps) {}

  async handleInbound(msg: InboundMessage): Promise<InboundOutcome> {
    const { invitations, classifier, clock } = this.deps;

    const inv = await invitations.findActive(msg.botId, msg.contactId, clock.now());
    if (!inv) return { kind: 'no_active_invitation' };

    const { decided, attempts } = await classifier.run({
      text: msg.text,
      invitation: {
        positionCode: inv.positionCode,
        startsAt: inv.startsAt,
        location: inv.location,
      },
    });

    if (!decided) {
      // Pertanyaan murni (mis. "berkasnya apa saja") bukan jawaban kehadiran: serahkan ke
      // asisten, jangan tandai review RSVP — bila asisten tidak bisa menjawab, ia mengeskalasi
      // sendiri (review "belum dibalas"). Ada tanda hadir/tolak/ganti jadwal yang kurang yakin
      // (mis. "siap kak, alamatnya dimana?") → tetap review di bawah.
      const rsvpHint = attempts.some((a) => intentToRsvp(a.intent) !== null);
      if (!rsvpHint && looksLikeQuestion(msg.text)) {
        return { kind: 'route_to_reply', invitationId: inv.id };
      }
      // Kehadiran sudah dipastikan → pesan tak terklasifikasi (sapaan, pertanyaan, "makasih")
      // bukan soal kehadiran: biarkan asisten yang menangani, jangan tandai review RSVP.
      if (!isAwaitingRsvp(inv.rsvpStatus)) {
        return {
          kind: 'unchanged',
          invitationId: inv.id,
          routeToReply: looksLikeQuestion(msg.text),
        };
      }
      await invitations.markNeedsReview(inv.id, msg.messageId, 'tidak ada klasifier yang yakin');
      return { kind: 'needs_review', invitationId: inv.id, reason: 'unclassified' };
    }

    const target = intentToRsvp(decided.intent);
    if (!target) {
      // question / other: tidak mengubah status
      return decided.intent === 'question'
        ? { kind: 'route_to_reply', invitationId: inv.id }
        : { kind: 'unchanged', invitationId: inv.id, routeToReply: false };
    }

    const decision = decideRsvpTransition(
      inv.rsvpStatus,
      target,
      { kind: 'classifier', confidence: decided.confidence, classifier: decided.classifier },
      await this.deps.minConfidence(),
    );

    if (!decision.ok) {
      if (decision.needsReview) {
        await invitations.markNeedsReview(inv.id, msg.messageId, decision.reason);
        return { kind: 'needs_review', invitationId: inv.id, reason: decision.reason };
      }
      return { kind: 'unchanged', invitationId: inv.id, routeToReply: decided.hasQuestion };
    }

    await invitations.applyRsvpChange({
      invitationId: inv.id,
      from: decision.from,
      to: decision.to,
      actor: { kind: 'classifier', confidence: decided.confidence, classifier: decided.classifier },
      sourceMessageId: msg.messageId,
      ...(decided.model ? { model: decided.model } : {}),
      ...(decided.promptVersion ? { promptVersion: decided.promptVersion } : {}),
    });
    return {
      kind: 'updated',
      invitationId: inv.id,
      to: decision.to,
      routeToReply: decided.hasQuestion,
    };
  }
}
