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
    struct EventInfo { string name; uint256 faceValue; uint16 feeBps; uint256 capacity; uint256 issued; }
    struct Ticket { uint256 eventId; address owner; uint256 price; uint256 revision; uint256 nonce; bool used; }
    mapping(uint256 => EventInfo) public events;
    mapping(uint256 => Ticket) public tickets;
    mapping(address => uint256) public credits;
    bytes32 public constant ENTRY_TYPEHASH = keccak256("Entry(uint256 ticketId,address owner,address gate,uint256 nonce,uint256 deadline,bytes32 deploymentId)");

    event EventCreated(uint256 indexed eventId, string name, uint256 faceValue, uint16 feeBps);
    event Issued(uint256 indexed ticketId, uint256 indexed eventId, address indexed owner);
    event Listed(uint256 indexed ticketId, address indexed seller, uint256 price, uint256 revision);
    event ListingCancelled(uint256 indexed ticketId);
    event Purchased(uint256 indexed ticketId, address indexed seller, address indexed buyer, uint256 price, uint256 fee);
    event Redeemed(uint256 indexed ticketId, address indexed owner, address indexed gate);
    event Withdrawn(address indexed account, uint256 amount);

    modifier onlyOrganizer() { require(msg.sender == organizer, "Organizer only"); _; }
    constructor(address gate_, bytes32 deploymentId_) EIP712("TicketSafe", "1") {
        require(gate_ != address(0) && gate_ != msg.sender, "Invalid gate");
        organizer = msg.sender; gate = gate_; deploymentId = deploymentId_;
    }
    function createEvent(string calldata name, uint256 faceValue, uint16 feeBps, uint256 capacity) external onlyOrganizer {
        require(bytes(name).length > 0 && bytes(name).length <= 80, "Invalid event name");
        require(faceValue > 0 && feeBps <= 1000 && capacity > 0 && capacity <= 1000, "Invalid policy");
        events[++eventCount] = EventInfo(name, faceValue, feeBps, capacity, 0);
        emit EventCreated(eventCount, name, faceValue, feeBps);
    }
    function issue(uint256 eventId, address owner) external onlyOrganizer {
        EventInfo storage e = events[eventId];
        require(e.capacity > 0 && e.issued < e.capacity, "Event missing or full");
        require(owner != address(0) && owner != address(this), "Invalid owner");
        e.issued++;
        tickets[++ticketCount] = Ticket(eventId, owner, 0, 0, 0, false);
        emit Issued(ticketCount, eventId, owner);
    }
    function list(uint256 id, uint256 price) external {
        Ticket storage t = tickets[id];
        require(t.owner == msg.sender, "Owner only");
        require(!t.used, "Ticket already used");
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
    /// Payment and ownership settle together; recipients withdraw their credited proceeds.
    function buy(uint256 id, uint256 expectedRevision) external payable nonReentrant {
        Ticket storage t = tickets[id];
        require(t.price > 0 && !t.used, "Ticket unavailable");
        require(t.revision == expectedRevision, "Listing changed; refresh");
        require(t.owner != msg.sender, "Cannot buy own ticket");
        require(msg.value == t.price, "Exact payment required");
        address seller = t.owner;
        uint256 price = t.price;
        uint256 fee = price * events[t.eventId].feeBps / 10000;
        t.owner = msg.sender; t.price = 0; t.revision++; t.nonce++;
        credits[seller] += price - fee; credits[organizer] += fee;
        emit Purchased(id, seller, msg.sender, price, fee);
    }
    /// @dev Domain includes chain ID and contract. Proof also binds owner, gate and nonce.
    function redeem(uint256 id, uint256 deadline, bytes calldata signature) external {
        require(msg.sender == gate, "Gate only");
        Ticket storage t = tickets[id];
        require(t.owner != address(0), "Unknown ticket");
        require(!t.used, "Ticket already used");
        require(t.price == 0, "Cancel listing before entry");
        require(block.timestamp <= deadline && deadline <= block.timestamp + 300, "Entry proof expired or too long");
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(ENTRY_TYPEHASH, id, t.owner, gate, t.nonce, deadline, deploymentId)));
        require(digest.recover(signature) == t.owner, "Invalid owner proof");
        t.used = true; t.nonce++; t.revision++;
        emit Redeemed(id, t.owner, msg.sender);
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
