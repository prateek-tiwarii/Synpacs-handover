type NoteLike = {
    flag_type?: string | null;
    note?: string | null;
};

export const BOOKMARK_NOTE_FLAG = 'bookmark_note';

const normalizeFlagType = (flagType?: string | null) =>
    typeof flagType === 'string' ? flagType.trim().toLowerCase() : '';

export const splitCaseNotes = <T extends NoteLike>(notes: T[] = []) => {
    const regularNotes = notes.filter((note) => normalizeFlagType(note.flag_type) !== BOOKMARK_NOTE_FLAG);
    const bookmarkNotes = notes.filter((note) => normalizeFlagType(note.flag_type) === BOOKMARK_NOTE_FLAG);

    return {
        regularNotes,
        bookmarkNotes,
    };
};

export const getNotesSearchText = <T extends NoteLike>(notes: T[] = []) =>
    notes
        .map((note) => (note.note || '').toLowerCase().trim())
        .filter(Boolean)
        .join(' ');
