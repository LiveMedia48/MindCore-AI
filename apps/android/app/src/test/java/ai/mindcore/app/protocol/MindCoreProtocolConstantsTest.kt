package ai.mindcore.app.protocol

import org.junit.Assert.assertTrue
import org.junit.Test

class MindCoreProtocolConstantsTest {
  @Test
  fun generatedCapabilitiesAreUniqueProtocolIds() {
    val values = MindCoreCapability.entries.map { it.rawValue }

    assertTrue(values.isNotEmpty())
    assertTrue(values.all { it.isNotBlank() && "." !in it })
    assertTrue(values.size == values.toSet().size)
  }

  @Test
  fun generatedCommandGroupsMatchTheirNamespaces() {
    val groups =
      listOf(
        MindCoreCameraCommand.NamespacePrefix to MindCoreCameraCommand.entries.map { it.rawValue },
        MindCoreSmsCommand.NamespacePrefix to MindCoreSmsCommand.entries.map { it.rawValue },
        MindCoreTalkCommand.NamespacePrefix to MindCoreTalkCommand.entries.map { it.rawValue },
        MindCoreLocationCommand.NamespacePrefix to MindCoreLocationCommand.entries.map { it.rawValue },
        MindCoreDeviceCommand.NamespacePrefix to MindCoreDeviceCommand.entries.map { it.rawValue },
        MindCoreNotificationsCommand.NamespacePrefix to MindCoreNotificationsCommand.entries.map { it.rawValue },
        MindCoreSystemCommand.NamespacePrefix to MindCoreSystemCommand.entries.map { it.rawValue },
        MindCorePhotosCommand.NamespacePrefix to MindCorePhotosCommand.entries.map { it.rawValue },
        MindCoreContactsCommand.NamespacePrefix to MindCoreContactsCommand.entries.map { it.rawValue },
        MindCoreCalendarCommand.NamespacePrefix to MindCoreCalendarCommand.entries.map { it.rawValue },
        MindCoreMotionCommand.NamespacePrefix to MindCoreMotionCommand.entries.map { it.rawValue },
        MindCoreCallLogCommand.NamespacePrefix to MindCoreCallLogCommand.entries.map { it.rawValue },
      )

    val commands = groups.flatMap { (prefix, values) -> values.onEach { assertTrue(it.startsWith(prefix)) } }
    assertTrue(commands.size == commands.toSet().size)
  }
}
