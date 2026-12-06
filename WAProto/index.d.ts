/**
 * TypeScript surface for the static WAProto module.
 *
 * The JavaScript schema is generated as a protobufjs static module. This
 * declaration intentionally keeps uncommon upstream fields structurally open
 * while explicitly typing the public message shapes used by xobe-baileys,
 * including the Sound Sticker extension (Message field 134 / Sticker field 26).
 */
type ProtoRecord = Record<string, any>;

export declare namespace proto {
  interface IADVSignedDeviceIdentity extends ProtoRecord {}
  interface IAIRichResponseSubMessage extends ProtoRecord {}
  interface IClientPayload extends ProtoRecord {}
  interface IContextInfo extends ProtoRecord {}
  interface IConversation extends ProtoRecord {}
  interface IEventResponse extends ProtoRecord {}
  interface IExternalBlobReference extends ProtoRecord {}
  interface IHistorySync extends ProtoRecord {}
  interface IMessage extends ProtoRecord {}
  interface IMessageKey extends ProtoRecord {}
  interface IPollUpdate extends ProtoRecord {}
  interface IReaction extends ProtoRecord {}
  interface ISyncActionData extends ProtoRecord {}
  interface ISyncActionValue extends ProtoRecord {}
  interface ISyncdMutation extends ProtoRecord {}
  interface ISyncdPatch extends ProtoRecord {}
  interface ISyncdRecord extends ProtoRecord {}
  interface ISyncdSnapshot extends ProtoRecord {}
  interface IUserReceipt extends ProtoRecord {}
  interface IWebMessageInfo extends ProtoRecord {}

  namespace Message {
    interface IMessage extends ProtoRecord {
      audioStickerMessage?: IFutureProofMessage | null;
      stickerMessage?: IStickerMessage | null;
    }
    interface IAudioMessage extends ProtoRecord {
      mimetype?: string | null;
      seconds?: number | null;
      ptt?: boolean | null;
      waveform?: Uint8Array | null;
      url?: string | null;
      directPath?: string | null;
      mediaKey?: Uint8Array | null;
    }
    interface IStickerMessage extends ProtoRecord {
      mimetype?: string | null;
      isAnimated?: boolean | null;
      emojis?: string | null;
      contextInfo?: IContextInfo | null;
      audioMessage?: IAudioMessage | null;
      url?: string | null;
      directPath?: string | null;
      mediaKey?: Uint8Array | null;
    }
    interface IFutureProofMessage extends ProtoRecord {
      message?: IMessage | null;
    }
    interface IAppStateSyncKeyData extends ProtoRecord {}
    interface IContactMessage extends ProtoRecord {}
    interface IContactsArrayMessage extends ProtoRecord {}
    interface IDocumentMessage extends ProtoRecord {}
    interface IExtendedTextMessage extends ProtoRecord {}
    interface IGroupInviteMessage extends ProtoRecord {}
    interface IHistorySyncNotification extends ProtoRecord {}
    interface IImageMessage extends ProtoRecord {}
    interface IListResponseMessage extends ProtoRecord {}
    interface ILocationMessage extends ProtoRecord {}
    interface IPeerDataOperationRequestMessage extends ProtoRecord {}
    interface IPollEncValue extends ProtoRecord {}
    interface IReactionMessage extends ProtoRecord {}
    interface ISenderKeyDistributionMessage extends ProtoRecord {}
    interface IVideoMessage extends ProtoRecord {}

    const create: (properties?: IMessage) => IMessage;
    const fromObject: (object: ProtoRecord) => IMessage;
    const encode: (message: IMessage, writer?: any) => any;
    const decode: (reader: any, length?: number) => IMessage;
    const verify: (message: ProtoRecord) => string | null;
    const AppStateSyncKeyData: { fromObject(object: ProtoRecord): IAppStateSyncKeyData };
    const AudioMessage: any;
    const StickerMessage: any;
    const EventResponseMessage: any;
    const PollVoteMessage: any;
    const RequestPaymentMessage: any;

    namespace ProductMessage {
      interface IProductSnapshot extends ProtoRecord {}
    }
  }

  namespace WebMessageInfo {
    const Status: any;
    const StubType: any;
    const fromObject: (object: ProtoRecord) => IWebMessageInfo;
    const encode: (message: IWebMessageInfo, writer?: any) => any;
    const decode: (reader: any, length?: number) => IWebMessageInfo;
  }

  namespace HistorySync {
    type HistorySyncType = any;
    const HistorySyncType: any;
  }

  namespace PinInChat {
    type Type = any;
    const Type: any;
  }

  namespace SyncActionValue {
    interface IContactAction extends ProtoRecord {}
    interface IPrivacySettingChannelsPersonalisedRecommendationAction extends ProtoRecord {}
    interface IPrivacySettingDisableLinkPreviewsAction extends ProtoRecord {}
    interface IPrivacySettingRelayAllCalls extends ProtoRecord {}
    interface IStatusPrivacyAction extends ProtoRecord {}
    interface ISyncActionMessageRange extends ProtoRecord {}
    interface ITimeFormatAction extends ProtoRecord {}
    namespace NotificationActivitySettingAction {
      type NotificationActivitySetting = any;
      const NotificationActivitySetting: any;
    }
  }

  namespace SyncdMutation {
    type SyncdOperation = any;
    const SyncdOperation: any;
  }

  namespace SyncdMutations {
    interface ISyncdMutation extends ProtoRecord {}
  }

  namespace ClientPayload {
    const create: (object: ProtoRecord) => IClientPayload;
    const fromObject: (object: ProtoRecord) => IClientPayload;
    const encode: (message: IClientPayload, writer?: any) => any;
    const decode: (reader: any, length?: number) => IClientPayload;
  }

  namespace HandshakeMessage {
    const create: (object: ProtoRecord) => ProtoRecord;
    const fromObject: (object: ProtoRecord) => ProtoRecord;
    const encode: (message: ProtoRecord, writer?: any) => any;
    const decode: (reader: any, length?: number) => ProtoRecord;
  }

  namespace MediaRetryNotification {
    const create: (object: ProtoRecord) => ProtoRecord;
    const fromObject: (object: ProtoRecord) => ProtoRecord;
    const encode: (message: ProtoRecord, writer?: any) => any;
    const decode: (reader: any, length?: number) => ProtoRecord;
  }
}

export default proto;
