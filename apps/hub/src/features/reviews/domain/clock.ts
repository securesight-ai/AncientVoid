/** EPIC-P112 T112.136: Uhr als Port — kein `Date.now()` in application/domain. */
export interface Clock {
	nowMs(): number;
}
