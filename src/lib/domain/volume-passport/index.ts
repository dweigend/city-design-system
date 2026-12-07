/** Module: Records addressed built volumes, their transformations and their recovered material. */

export {
	/** Validates and detaches an immutable volume passport. */ createVolumePassport,
	/** Indexes unique volume addresses in a versioned immutable register. */ createVolumePassportRegister,
	/** Looks up one own address in the register. */ readVolumePassport,
	/** Lists dated buried volumes tied to a given site address. */ readBuriedRemains,
	/** Builds a new audit chain containing each source's provenance and address. */ readVolumeHistory
} from './passports';
export {
	/** Current purpose of a volume. */ type VolumeUse,
	/** Bearing category, stratum and depth. */ type VolumeFoundation,
	/** Stable address, constituent cells, physical state and provenance of a built volume. */ type VolumePassport,
	/** Versioned passport lookup by stable volume address. */ type VolumePassportRegister,
	/** Two cell addresses with an authoritative common face and its orientation. */ type VolumeFace,
	/** Recoverable material carried from one build phase at a source address. */ type VolumeStock
} from './volume-types';
export {
	/** Merges face-adjacent vacant volumes. A merge across datum defaults to an above-datum address. */ readVolumeMerge,
	/** Builds over a cultural predecessor and retains its bearing and material record. */ readVolumeRenewal,
	/** Address, ownership and use of a volume built over cultural remains. */ type RenewalSpec
} from './renewal';
export {
	/** Creates an empty versioned material and nutrient reserve. */ createMaterialLedger,
	/** Credits physically recovered stock once per source material generation. */ readMaterialDeposit,
	/** Identity of the credited material generation, even after its balance is spent. */ readMaterialLotKey,
	/** Totals remaining material volume and nutrient mass. */ readMaterialReserve,
	/** Debits stock in deposit order and returns the contributing lots on success. */ readMaterialWithdrawal,
	/** Recoverable resources from one audited predecessor. */ type MaterialLot,
	/** A versioned reserve retaining the provenance of spent lots. */ type MaterialLedger
} from './ledger';

export {
	/** Returns remaining material lots independently of the historical footprint. */ readVolumeStock,
	/** Identifies material by source address and build phase. */ readVolumeStockKey
} from './stock';

export {
	/** Checks imported volume identity, use, dimensions and ownership. */ validateVolumeIntent,
	/** Validates vacancy and its elapsed ticks before filtering. */ validateVacancy
} from './validation';
