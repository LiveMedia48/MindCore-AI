import XCTest
@testable import MindCoreChatUI

final class ChatComposerSlashQueryTests: XCTestCase {
    func testPanelCompletesTheNameBeingTyped() {
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "/"), "")
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "/emil"), "emil")
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "  /emil_design_eng"), "emil_design_eng")
    }

    func testSpaceAfterTheNameClosesThePanel() {
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "/emil_design_eng "))
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "/release check this"))
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "/new\n"))
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "/ "))
    }

    func testSkillKeepsThePanelForItsArgument() {
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "/skill"), "skill")
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "/skill "), "skill ")
        XCTAssertEqual(MindCoreChatComposer.slashQuery(forDraft: "/skill git"), "skill git")
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "/skill github "))
    }

    func testOtherTextHasNoPanel() {
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "hello /emil"))
        XCTAssertNil(MindCoreChatComposer.slashQuery(forDraft: "//not a command"))
    }
}
