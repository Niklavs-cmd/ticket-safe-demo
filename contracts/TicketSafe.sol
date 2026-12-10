// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Educational local-chain prototype. No external ticket imports or real money.
/// @dev Deliberately not ERC-721: there is no unrestricted transfer/approval bypass.
contract TicketSafe is EIP712, ReentrancyGuard {
    using ECDSA for bytes32;
    address public immutable organizer;
    address public immutable gate;
    bytes32 public immutable deploymentId;
    uint256 public eventCount;
    uint256 public ticketCount;
    struct EventInfo { string name; uint256 faceValue; uint16 feeBps; uint256 capacity; uint256 issued; uint256 startsAt; uint256 endsAt; }
    struct Ticket { uint256 eventId; address owner; uint256 price; uint256 revision; uint256 nonce; bool used; bool voided; bool sellerSubmitted; bool settled; }
    struct Purchase { address seller; address buyer; uint256 amount; uint256 fee; }
    enum ClaimStatus { None, Pending, Rejected, Approved }
    struct Claim { ClaimStatus status; uint8 reason; }
    mapping(uint256 => EventInfo) public events;
    mapping(uint256 => Ticket) public tickets;
    mapping(address => uint256) public credits;
    mapping(uint256 => Purchase[]) private purchases;
    mapping(uint256 => Claim) public claims;
    mapping(uint256 => uint256) public heldAmount;
    mapping(uint256 => mapping(bytes32 => bool)) public submittedReferences;
    uint256 public constant MAX_PURCHASES = 20;
    uint256 public constant CLAIM_WINDOW = 24 hours;
    bytes32 public constant ENTRY_TYPEHASH = keccak256("Entry(uint256 ticketId,address owner,address gate,uint256 nonce,uint256 deadline,bytes32 deploymentId)");

    event EventCreated(uint256 indexed eventId, string name, uint256 faceValue, uint16 feeBps);
    event Issued(uint256 indexed ticketId, uint256 indexed eventId, address indexed owner);
    event SampleSubmitted(uint256 indexed ticketId, uint256 indexed eventId, address indexed owner, bytes32 referenceHash);
    event Listed(uint256 indexed ticketId, address indexed seller, uint256 price, uint256 revision);
    event ListingCancelled(uint256 indexed ticketId);
    event Purchased(uint256 indexed ticketId, address indexed seller, address indexed buyer, uint256 price, uint256 fee);
    event Redeemed(uint256 indexed ticketId, address indexed owner, address indexed gate);
    event Withdrawn(address indexed account, uint256 amount);
    event PaymentHeld(uint256 indexed ticketId, address indexed buyer, uint256 amount);
    event ProceedsReleased(uint256 indexed ticketId, address indexed seller, uint256 amount, uint256 fee);
    event IssueReported(uint256 indexed ticketId, address indexed buyer, uint8 reason);
    event RefundResolved(uint256 indexed ticketId, bool approved);
    event BuyerRefunded(uint256 indexed ticketId, address indexed buyer, uint256 amount);
    event ExpiredPaymentReleased(uint256 indexed ticketId);

    modifier onlyOrganizer() { require(msg.sender == organizer, "Organizer only"); _; }
    constructor(address gate_, bytes32 deploymentId_) EIP712("TicketSafe", "1") {
        require(gate_ != address(0) && gate_ != msg.sender, "Invalid gate");
        organizer = msg.sender; gate = gate_; deploymentId = deploymentId_;
    }
    function createEvent(string calldata name, uint256 faceValue, uint16 feeBps, uint256 capacity, uint256 startsAt, uint256 endsAt) external onlyOrganizer {
        require(bytes(name).length > 0 && bytes(name).length <= 80, "Invalid event name");
        require(faceValue > 0 && feeBps <= 1000 && capacity > 0 && capacity <= 1000, "Invalid policy");
        require(startsAt > 0 && endsAt > startsAt && endsAt > block.timestamp && endsAt <= type(uint64).max, "Invalid event schedule");
        events[++eventCount] = EventInfo(name, faceValue, feeBps, capacity, 0, startsAt, endsAt);
        emit EventCreated(eventCount, name, faceValue, feeBps);
    }
    function issue(uint256 eventId, address owner) external onlyOrganizer {
        EventInfo storage e = events[eventId];
        require(e.capacity > 0 && e.issued < e.capacity, "Event missing or full");
        require(block.timestamp < e.endsAt, "Event has ended");
        require(owner != address(0) && owner != address(this), "Invalid owner");
        e.issued++;
        tickets[++ticketCount] = Ticket(eventId, owner, 0, 0, 0, false, false, false, false);
        emit Issued(ticketCount, eventId, owner);
    }
    /// @notice Creates fictional seller-supplied inventory; this is not external ticket verification.
    function submitTicket(uint256 eventId, bytes32 referenceHash) external {
        require(msg.sender != organizer && msg.sender != gate, "Fan only");
        EventInfo storage e = events[eventId];
        require(e.capacity > 0 && e.issued < e.capacity, "Event missing or full");
        require(block.timestamp < e.endsAt, "Event has ended");
        require(referenceHash != bytes32(0), "Invalid reference hash");
        require(!submittedReferences[eventId][referenceHash], "Reference already submitted");
        submittedReferences[eventId][referenceHash] = true;
        e.issued++;
        tickets[++ticketCount] = Ticket(eventId, msg.sender, 0, 0, 0, false, false, true, false);
        emit SampleSubmitted(ticketCount, eventId, msg.sender, referenceHash);
    }
    function list(uint256 id, uint256 price) external {
        Ticket storage t = tickets[id];
        require(t.owner == msg.sender, "Owner only");
        require(!t.used, "Ticket already used");
        require(!t.voided, "Ticket refunded and void");
        require(!t.settled && block.timestamp < events[t.eventId].endsAt, "Event has ended");
        require(claims[id].status != ClaimStatus.Pending, "Refund review pending");
        require(purchases[id].length < MAX_PURCHASES, "Resale limit reached");
        require(price > 0 && price <= events[t.eventId].faceValue, "Price exceeds cap or is zero");
        t.price = price; t.revision++; t.nonce++;
        emit Listed(id, msg.sender, price, t.revision);
    }
    function cancelListing(uint256 id) external {
        Ticket storage t = tickets[id];
        require(t.owner == msg.sender, "Owner only");
        require(t.price > 0, "Ticket not listed");
        t.price = 0; t.revision++; t.nonce++;
        emit ListingCancelled(id);
    }
    /// @dev Expected revision binds checkout to the exact listing the buyer saw.
    /// Ownership changes atomically with custody of the payment, not a seller payout.
    /// Every sale in the chain stays held until entry; resale cannot free a bad seller's funds.
    function buy(uint256 id, uint256 expectedRevision) external payable nonReentrant {
        Ticket storage t = tickets[id];
        require(t.price > 0 && !t.used && !t.voided, "Ticket unavailable");
        require(!t.settled && block.timestamp < events[t.eventId].endsAt, "Event has ended");
        require(claims[id].status != ClaimStatus.Pending, "Refund review pending");
        require(purchases[id].length < MAX_PURCHASES, "Resale limit reached");
        require(t.revision == expectedRevision, "Listing changed; refresh");
        require(t.owner != msg.sender, "Cannot buy own ticket");
        require(msg.value == t.price, "Exact payment required");
        address seller = t.owner;
        uint256 price = t.price;
        uint256 fee = price * events[t.eventId].feeBps / 10000;
        t.owner = msg.sender; t.price = 0; t.revision++; t.nonce++;
        purchases[id].push(Purchase(seller, msg.sender, price, fee));
        heldAmount[id] += price;
        delete claims[id];
        emit Purchased(id, seller, msg.sender, price, fee);
        emit PaymentHeld(id, msg.sender, price);
    }
    /// @dev Domain includes chain ID and contract. Proof also binds owner, gate and nonce.
    function redeem(uint256 id, uint256 deadline, bytes calldata signature) external {
        require(msg.sender == gate, "Gate only");
        Ticket storage t = tickets[id];
        require(t.owner != address(0), "Unknown ticket");
        require(!t.used, "Ticket already used");
        require(!t.voided, "Ticket refunded and void");
        require(!t.settled && block.timestamp < events[t.eventId].endsAt, "Event has ended");
        require(claims[id].status != ClaimStatus.Pending, "Refund review pending");
        require(t.price == 0, "Cancel listing before entry");
        require(block.timestamp <= deadline && deadline <= block.timestamp + 300, "Entry proof expired or too long");
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(ENTRY_TYPEHASH, id, t.owner, gate, t.nonce, deadline, deploymentId)));
        require(digest.recover(signature) == t.owner, "Invalid owner proof");
        t.used = true; t.nonce++; t.revision++;
        _settle(id, false);
        emit Redeemed(id, t.owner, msg.sender);
    }
    /// @notice Filing a claim freezes this ticket; it does not prove a failed scan or pay a refund.
    /// Reason codes: 1 entry refused, 2 event cancelled, 3 other. Never store personal evidence here.
    function reportIssue(uint256 id, uint8 reason) external {
        Ticket storage t = tickets[id];
        require(t.owner == msg.sender, "Owner only");
        require(!t.used && !t.voided && !t.settled && heldAmount[id] > 0, "No protected purchase");
        require(block.timestamp <= events[t.eventId].endsAt + CLAIM_WINDOW, "Claim deadline passed");
        require(t.price == 0, "Cancel listing before claim");
        require(claims[id].status == ClaimStatus.None, "Claim already submitted");
        require(reason >= 1 && reason <= 3, "Invalid claim reason");
        claims[id] = Claim(ClaimStatus.Pending, reason);
        t.nonce++; t.revision++;
        emit IssueReported(id, msg.sender, reason);
    }
    /// @notice The organizer account stands in for trusted support in this local prototype.
    /// Evidence review is external to this contract. The buyer cannot approve their own claim.
    function resolveRefund(uint256 id, bool approved) external onlyOrganizer {
        require(claims[id].status == ClaimStatus.Pending, "No pending claim");
        Ticket storage t = tickets[id];
        claims[id].status = approved ? ClaimStatus.Approved : ClaimStatus.Rejected;
        t.nonce++; t.revision++;
        if (approved) {
            t.voided = true;
            _settle(id, true);
        }
        emit RefundResolved(id, approved);
    }
    function purchaseCount(uint256 id) external view returns (uint256) { return purchases[id].length; }
    function purchaseAt(uint256 id, uint256 index) external view returns (Purchase memory) { return purchases[id][index]; }
    /// @notice Anyone may finalize an undisputed no-show after the published claim window.
    function releaseExpired(uint256 id) external {
        Ticket storage t = tickets[id];
        require(t.owner != address(0), "Unknown ticket");
        require(!t.settled && heldAmount[id] > 0, "No held payment");
        require(block.timestamp > events[t.eventId].endsAt + CLAIM_WINDOW, "Claim window still open");
        require(claims[id].status != ClaimStatus.Pending, "Refund review pending");
        t.price = 0; t.nonce++; t.revision++;
        _settle(id, false);
        emit ExpiredPaymentReleased(id);
    }
    /// @dev At most MAX_PURCHASES iterations, credits only: no external calls during settlement.
    function _settle(uint256 id, bool refund) private {
        require(!tickets[id].settled, "Payment already settled");
        tickets[id].settled = true;
        heldAmount[id] = 0;
        for (uint256 i = 0; i < purchases[id].length; i++) {
            Purchase storage p = purchases[id][i];
            if (refund) {
                credits[p.buyer] += p.amount;
                emit BuyerRefunded(id, p.buyer, p.amount);
            } else {
                credits[p.seller] += p.amount - p.fee;
                credits[organizer] += p.fee;
                emit ProceedsReleased(id, p.seller, p.amount - p.fee, p.fee);
            }
        }
    }
    function withdraw() external nonReentrant {
        uint256 amount = credits[msg.sender];
        require(amount > 0, "Nothing to withdraw");
        credits[msg.sender] = 0;
        (bool success,) = payable(msg.sender).call{value: amount}("");
        require(success, "Withdrawal failed");
        emit Withdrawn(msg.sender, amount);
    }
}
